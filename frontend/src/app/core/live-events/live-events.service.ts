import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { BroadcastChannel, createLeaderElection, type LeaderElector } from 'broadcast-channel';
import type { LogFilters, LogPage } from './live-log.models';
import { AuthService } from '../auth/auth.service';
import { ApiAvailabilityService } from '../availability/api-availability.service';
import { ApiClient } from '../http/api-client';

type LiveState = 'connecting' | 'live' | 'disconnected' | 'unavailable';

interface DownloadItem {
  request: { id: string; createdAt: string };
}

type LogRequest = LogFilters & { id: string; cursor: string };

interface Demand {
  downloads: boolean;
  logs: LogRequest[];
}

interface Leader {
  tab: string;
  epoch: string;
  state: LiveState;
}

interface LogBatch {
  subscriptionId: string;
  page: LogPage;
}

interface DownloadBatch<T> {
  generation: number;
  data: T;
}

type Payload =
  | { kind: 'snapshot' | 'updates'; items: DownloadItem[] }
  | { kind: 'removed'; ids: string[] }
  | { kind: 'logs'; batch: LogBatch }
  | { kind: 'log-error'; subscriptionId: string };

type Message =
  | ({ type: 'leader' } & Leader)
  | { type: 'hello' }
  | { type: 'release'; epoch: string }
  | { type: 'demand'; epoch: string; tab: string; demand: Demand; needsSnapshot: boolean }
  | { type: 'data'; epoch: string; to?: string; payload: Payload }
  | { type: 'session-ended' };

const PRESENCE_INTERVAL = 4000;
const FOLLOWER_TIMEOUT = 90_000;
const STREAM_TIMEOUT = 15_000;
const RETRY_DELAY = 2000;
const MAX_LOG_SUBSCRIPTIONS = 64;

function identifier(): string {
  // getRandomValues also works on an HTTP LAN origin.
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (value) => value.toString(16).padStart(2, '0')).join('');
}

@Injectable({ providedIn: 'root' })
export class LiveEventsService {
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthService);
  private readonly availability = inject(ApiAvailabilityService);
  private readonly router = inject(Router);
  private readonly tab = identifier();
  private readonly downloadListeners = new Set<(items: DownloadItem[]) => void>();
  private readonly logListeners = new Map<
    string,
    { filters: LogFilters; cursor: () => string; receive: (page: LogPage) => void; error: () => void }
  >();
  private readonly followers = new Map<string, { demand: Demand; lastSeen: number }>();
  private readonly status = signal<LiveState>('connecting');
  readonly state = this.status.asReadonly();
  private readonly sessionChange = signal<{ authenticated: boolean } | undefined>(undefined);
  readonly sessionReset = this.sessionChange.asReadonly();

  private key: string | null = null;
  private channel?: BroadcastChannel<Message>;
  private elector?: LeaderElector;
  private leader?: Leader;
  private ownsStream = false;
  private suspended = false;
  private snapshot?: DownloadItem[];
  private source?: EventSource;
  private connectionId?: string;
  private revision = 0;
  private downloadsRequested = false;
  private downloadGeneration = 0;
  private sentSubscriptions?: string;
  private acceptedLogs = new Set<string>();
  private rejectedLogs = new Set<string>();
  private lastEvent = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private recovering = false;

  constructor() {
    effect(() => {
      const key = this.auth.liveEventsKey();

      untracked(() => this.changeSession(key));
    });
    const presence = setInterval(() => this.tick(), PRESENCE_INTERVAL);
    const hide = () => {
      this.suspended = true;

      if (this.ownsStream) this.release();
      else this.advertise({ downloads: false, logs: [] });
      this.dispose();
    };
    const show = () => {
      if (!this.suspended) return;
      this.suspended = false;
      this.openChannel();
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') this.tick();
    };

    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    document.addEventListener('freeze', hide);
    document.addEventListener('resume', show);
    document.addEventListener('visibilitychange', visibility);
    inject(DestroyRef).onDestroy(() => {
      hide();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      document.removeEventListener('freeze', hide);
      document.removeEventListener('resume', show);
      document.removeEventListener('visibilitychange', visibility);
      clearInterval(presence);
    });
  }

  watchDownloads<T extends DownloadItem>(receive: (items: T[]) => void): () => void {
    // The feature owns the rest of the download DTO. The coordinator only reads its identity and order.
    const listener = (items: DownloadItem[]) => receive(items as T[]);

    this.downloadListeners.add(listener);

    if (this.snapshot) listener(this.snapshot);
    this.demandChanged();

    return () => {
      this.downloadListeners.delete(listener);

      if (!this.ownsStream && !this.downloadListeners.size) this.snapshot = undefined;
      this.demandChanged();
    };
  }

  watchLogs(filters: LogFilters, cursor: () => string, receive: (page: LogPage) => void, error: () => void): () => void {
    const id = `${this.tab}-${identifier()}`;

    this.logListeners.set(id, { filters, cursor, receive, error });
    this.demandChanged();

    return () => {
      this.logListeners.delete(id);
      this.demandChanged();
    };
  }

  private changeSession(key: string | null) {
    if (key === this.key) {
      if (!key) this.status.set('unavailable');

      return;
    }

    const replaced = this.key !== null;

    this.dispose(replaced);
    this.key = key;

    if (replaced) {
      this.logListeners.clear();
      this.sessionChange.set({ authenticated: key !== null });
    }

    this.openChannel();
  }

  private openChannel() {
    if (!this.key || this.suspended) {
      this.status.set('unavailable');

      return;
    }

    try {
      if (typeof EventSource === 'undefined') throw new Error('EventSource unavailable');
      const channel = new BroadcastChannel<Message>(`dmdl-live-events-v1-${this.key}`);

      this.channel = channel;
      const elector = createLeaderElection(channel);

      this.elector = elector;
      this.status.set('connecting');
      channel.onmessage = (message) => {
        if (this.channel === channel && this.key === this.auth.liveEventsKey()) this.receive(message);
      };
      this.elect(elector);
      this.post({ type: 'hello' });
    } catch {
      this.dispose();
      this.status.set('unavailable');
    }
  }

  private elect(elector: LeaderElector) {
    elector.onduplicate = () => {
      if (this.elector === elector && this.ownsStream) this.announce();
    };
    void elector
      .awaitLeadership()
      .then(() => {
        if (this.elector !== elector || this.key !== this.auth.liveEventsKey()) return;
        this.ownsStream = true;
        this.leader = { tab: this.tab, epoch: identifier(), state: 'connecting' };
        this.snapshot = undefined;
        this.announce();
        this.reconcile();
      })
      .catch(() => {
        if (this.elector !== elector) return;
        this.dispose();
        this.status.set('unavailable');
      });
  }

  private receive(message: Message) {
    if (message.type === 'hello') {
      if (this.ownsStream) this.announce();

      return;
    }

    if (message.type === 'session-ended') {
      this.dispose();
      void this.auth.expireSession();

      return;
    }

    if (message.type === 'leader') {
      if (this.ownsStream) {
        if (this.tab < message.tab) {
          this.announce();

          return;
        }

        this.yieldLeadership();
      }

      const changed = this.leader?.epoch !== message.epoch;
      const reconnecting = message.state === 'disconnected' && this.leader?.state !== 'disconnected';

      if (changed) this.snapshot = undefined;
      this.leader = message;
      this.status.set(message.state);

      if (changed || reconnecting || (this.downloadListeners.size && !this.snapshot)) this.advertise();

      return;
    }

    if (message.epoch !== this.leader?.epoch) return;

    if (message.type === 'release' && !this.ownsStream) {
      this.leader = undefined;
      this.snapshot = undefined;
      this.status.set('connecting');
    } else if (message.type === 'demand' && this.ownsStream) {
      if (message.demand.downloads || message.demand.logs.length) {
        this.followers.set(message.tab, { demand: message.demand, lastSeen: Date.now() });
      } else {
        this.followers.delete(message.tab);
      }

      if (message.needsSnapshot && message.demand.downloads && this.snapshot) {
        this.relay({ kind: 'snapshot', items: this.snapshot }, message.tab);
      }

      this.reconcile();
    } else if (message.type === 'data' && !this.ownsStream && (!message.to || message.to === this.tab)) {
      this.apply(message.payload);
    }
  }

  private localDemand(): Demand {
    return {
      downloads: this.downloadListeners.size > 0,
      logs: Array.from(this.logListeners, ([id, log]) => ({ ...log.filters, id, cursor: log.cursor() })),
    };
  }

  private demandChanged() {
    if (this.ownsStream) this.reconcile();
    else this.advertise();
  }

  private advertise(demand = this.localDemand()) {
    if (this.leader) {
      this.post({ type: 'demand', epoch: this.leader.epoch, tab: this.tab, demand, needsSnapshot: !this.snapshot });
    }
  }

  private announce(state = this.status()) {
    if (!this.leader) return;
    this.status.set(state);
    this.leader.state = state;
    this.post({ ...this.leader, type: 'leader' });
  }

  private tick() {
    if (!this.channel) return;
    if (!this.ownsStream) {
      this.advertise();

      return;
    }

    const now = Date.now();

    for (const [tab, follower] of this.followers) {
      if (now - follower.lastSeen > FOLLOWER_TIMEOUT) this.followers.delete(tab);
    }

    this.announce();

    if (this.source && now - this.lastEvent > STREAM_TIMEOUT) void this.recover();
    else this.reconcile();
  }

  private reconcile() {
    const local = this.localDemand();
    const demands = [local, ...Array.from(this.followers.values(), (follower) => follower.demand)];
    const downloads = demands.some((demand) => demand.downloads);
    const requested = demands.flatMap((demand) => demand.logs);

    if (downloads !== this.downloadsRequested) {
      this.downloadsRequested = downloads;

      if (downloads) this.downloadGeneration++;
      else this.snapshot = undefined;
    }

    if (!downloads && !requested.length) {
      this.closeSource();

      return;
    }

    if (this.recovering) return;
    if (!this.source) {
      this.openSource();

      return;
    }

    if (!this.connectionId) return;
    // Preserve existing subscriptions when a new request would exceed capacity.
    const ordered = [
      ...requested.filter((log) => this.acceptedLogs.has(log.id)),
      ...requested.filter((log) => !this.acceptedLogs.has(log.id)),
    ];
    const logs = ordered.slice(0, MAX_LOG_SUBSCRIPTIONS);
    const rejected = ordered.slice(MAX_LOG_SUBSCRIPTIONS);

    this.acceptedLogs = new Set(logs.map((log) => log.id));

    for (const log of rejected) {
      if (!this.rejectedLogs.has(log.id)) this.relayLog(log.id, { kind: 'log-error', subscriptionId: log.id });
    }

    this.rejectedLogs = new Set(rejected.map((log) => log.id));

    const generation = downloads ? this.downloadGeneration : null;
    const signature = JSON.stringify([generation, logs.map((log) => log.id).sort()]);

    if (signature === this.sentSubscriptions) return;
    this.sentSubscriptions = signature;
    const source = this.source;

    void this.api
      .put(`/events/${this.connectionId}/subscriptions`, { revision: ++this.revision, downloads: generation, logs })
      .catch(() => {
        if (this.source === source) void this.recover();
      });
  }

  private openSource() {
    const source = new EventSource(`${this.api.base}/events`, { withCredentials: true });

    this.source = source;
    this.lastEvent = Date.now();
    this.announce('connecting');
    const listen = <T>(name: string, receive: (value: T) => void) => {
      source.addEventListener(name, (event) => {
        if (this.source !== source || this.key !== this.auth.liveEventsKey()) return;
        this.lastEvent = Date.now();
        receive(JSON.parse((event as MessageEvent<string>).data) as T);
      });
    };

    listen<{ id: string }>('ready', ({ id }) => {
      this.connectionId = id;
      this.announce('live');
      this.reconcile();
    });
    const download = <T>(name: string, payload: (data: T) => Payload) => {
      listen<DownloadBatch<T>>(name, ({ generation, data }) => {
        if (this.downloadsRequested && generation === this.downloadGeneration) this.relay(payload(data));
      });
    };

    download<DownloadItem[]>('downloads', (items) => ({ kind: 'snapshot', items }));
    download<DownloadItem[]>('download-updates', (items) => ({ kind: 'updates', items }));
    download<string[]>('downloads-removed', (ids) => ({ kind: 'removed', ids }));
    listen<LogBatch>('logs', (batch) => this.relayLog(batch.subscriptionId, { kind: 'logs', batch }));
    listen<{ subscriptionId: string }>('log-subscription-error', ({ subscriptionId }) => {
      this.relayLog(subscriptionId, { kind: 'log-error', subscriptionId });
    });
    listen('heartbeat', () => undefined);
    listen('session-ended', () => void this.auth.expireSession());
    source.onerror = () => {
      if (this.source === source) void this.recover();
    };
  }

  private async recover() {
    if (this.recovering || !this.ownsStream) return;
    this.closeSource();
    this.announce('disconnected');
    this.recovering = true;
    const epoch = this.leader?.epoch;

    try {
      const valid = await this.auth.refreshSession();

      if (epoch !== this.leader?.epoch) return;
      if (!valid) {
        void this.auth.expireSession();

        return;
      }

      if (this.localDemand().downloads || Array.from(this.followers.values()).some((follower) => follower.demand.downloads)) {
        const items = await this.api.get<DownloadItem[]>('/downloads');

        if (epoch === this.leader?.epoch) this.relay({ kind: 'snapshot', items });
      }
    } catch {
      if (epoch === this.leader?.epoch) await this.availability.confirmAndGoOffline(this.router.url);
    }

    if (epoch !== this.leader?.epoch) return;
    this.retry = setTimeout(() => {
      this.recovering = false;
      this.reconcile();
    }, RETRY_DELAY);
  }

  private relayLog(id: string, payload: Payload) {
    if (this.logListeners.has(id)) {
      this.apply(payload);

      return;
    }

    const tab = Array.from(this.followers).find(([, follower]) => follower.demand.logs.some((log) => log.id === id))?.[0];

    if (tab) this.relay(payload, tab);
  }

  private relay(payload: Payload, to?: string) {
    if (!this.leader) return;
    if (!to) this.apply(payload);
    this.post({ type: 'data', epoch: this.leader.epoch, payload, to });
  }

  private apply(payload: Payload) {
    if (payload.kind === 'logs') {
      this.logListeners.get(payload.batch.subscriptionId)?.receive(payload.batch.page);

      return;
    }

    if (payload.kind === 'log-error') {
      this.logListeners.get(payload.subscriptionId)?.error();

      return;
    }

    if (payload.kind === 'snapshot') this.snapshot = payload.items;
    else if (this.snapshot && payload.kind === 'updates') {
      const items = new Map(this.snapshot.map((item) => [item.request.id, item]));

      for (const item of payload.items) items.set(item.request.id, item);

      this.snapshot = [...items.values()].sort(
        (a, b) => b.request.createdAt.localeCompare(a.request.createdAt) || a.request.id.localeCompare(b.request.id),
      );
    } else if (this.snapshot && payload.kind === 'removed') {
      const ids = new Set(payload.ids);

      this.snapshot = this.snapshot.filter((item) => !ids.has(item.request.id));
    }

    if (this.snapshot) for (const receive of this.downloadListeners) receive(this.snapshot);
  }

  private post(message: Message) {
    const channel = this.channel;

    // Catch send failures; the next presence announcement re-establishes demand.
    void channel?.postMessage(message).catch(() => {
      if (this.channel === channel && message.type === 'data' && this.ownsStream) void this.recover();
    });
  }

  private closeSource() {
    this.source?.close();
    this.source = undefined;
    this.connectionId = undefined;
    this.sentSubscriptions = undefined;
  }

  private release() {
    if (this.leader) this.post({ type: 'release', epoch: this.leader.epoch });
  }

  private yieldLeadership() {
    // broadcast-channel associates each channel instance with one elector for its lifetime.
    this.dispose();
    this.openChannel();
  }

  private resetLeadership() {
    this.closeSource();
    this.ownsStream = false;
    this.leader = undefined;
    this.snapshot = undefined;
    this.followers.clear();
    this.downloadsRequested = false;
    this.acceptedLogs.clear();
    this.rejectedLogs.clear();
    this.recovering = false;
    clearTimeout(this.retry);
  }

  private dispose(notifySessionEnded = false) {
    const channel = this.channel;
    const elector = this.elector;

    this.resetLeadership();
    this.channel = undefined;
    this.elector = undefined;

    if (!channel) return;
    channel.onmessage = null;
    const notify = notifySessionEnded ? channel.postMessage({ type: 'session-ended' }).catch(() => undefined) : Promise.resolve();

    void notify
      .then(() => elector?.die())
      .catch(() => undefined)
      .finally(() => channel.close().catch(() => undefined));
  }
}
