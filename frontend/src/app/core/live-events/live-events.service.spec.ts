import { createEnvironmentInjector, EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { LogFilters, LogPage } from './live-log.models';
import { AuthService } from '../auth/auth.service';
import { ApiAvailabilityService } from '../availability/api-availability.service';
import { ApiClient } from '../http/api-client';
import { LiveEventsService } from './live-events.service';

const election = vi.hoisted(() => {
  class Channel {
    static peers = new Set<Channel>();
    onmessage: ((message: unknown) => void) | null = null;

    constructor(readonly name: string) {
      Channel.peers.add(this);
    }

    async postMessage(message: unknown) {
      const peers = [...Channel.peers].filter((peer) => peer !== this && peer.name === this.name);

      await Promise.resolve();

      for (const peer of peers) peer.onmessage?.(structuredClone(message));
    }

    async close() {
      Channel.peers.delete(this);
    }
  }

  class Elector {
    static candidates = new Set<Elector>();
    leader = false;
    onduplicate = () => undefined;
    private promoteCandidate!: () => void;
    private readonly claim = new Promise<void>((resolve) => {
      this.promoteCandidate = resolve;
    });

    constructor(private readonly channel: Channel) {
      Elector.candidates.add(this);
    }

    awaitLeadership() {
      this.choose();

      return this.claim;
    }

    promote() {
      this.leader = true;
      this.promoteCandidate();
    }

    async die() {
      Elector.candidates.delete(this);
      this.leader = false;
      this.choose();
    }

    private choose() {
      const candidates = [...Elector.candidates].filter((candidate) => candidate.channel.name === this.channel.name);

      if (!candidates.some((candidate) => candidate.leader)) candidates[0]?.promote();
    }
  }

  return { Channel, Elector };
});

vi.mock('broadcast-channel', () => ({
  BroadcastChannel: election.Channel,
  createLeaderElection: (channel: InstanceType<typeof election.Channel>) => new election.Elector(channel),
}));

class Source extends EventTarget {
  static instances: Source[] = [];
  closed = false;
  onerror?: () => void;

  constructor(
    readonly url: string,
    readonly options: EventSourceInit,
  ) {
    super();
    Source.instances.push(this);
  }

  emit(name: string, data: unknown) {
    this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) }));
  }

  close() {
    this.closed = true;
  }
}

interface Request {
  revision: number;
  downloads: number | null;
  logs: (LogFilters & { id: string; cursor: string })[];
}

describe('Shared live events', () => {
  const injectors: EnvironmentInjector[] = [];
  const defaultFilters: LogFilters = { source: 'aria2', levels: ['ERROR'], text: '' };

  function tab(session = 'session-one') {
    const key = signal<string | null>(session);
    const expireSession = vi.fn(async () => key.set(null));
    const refreshSession = vi.fn(async () => true);
    const confirmAndGoOffline = vi.fn(async () => false);
    const requests: Request[] = [];
    const injector = createEnvironmentInjector(
      [
        LiveEventsService,
        { provide: AuthService, useValue: { liveEventsKey: key, expireSession, refreshSession } },
        { provide: Router, useValue: { url: '/logs' } },
        { provide: ApiAvailabilityService, useValue: { confirmAndGoOffline } },
        {
          provide: ApiClient,
          useValue: {
            base: '/api',
            get: async () => [],
            put: async (_: string, request: Request) => requests.push(structuredClone(request)),
          },
        },
      ],
      TestBed.inject(EnvironmentInjector),
    );

    injectors.push(injector);

    return { service: injector.get(LiveEventsService), injector, key, requests, expireSession, refreshSession, confirmAndGoOffline };
  }

  async function settle() {
    TestBed.tick();

    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
  }

  function batch(cursor: string): LogPage {
    return { cursor, records: [], olderCursor: null, hasMore: false, gap: null, sources: [] };
  }

  function download(id: string) {
    return { request: { id, createdAt: '2026-12-03T10:00:00Z' } };
  }

  beforeEach(() => {
    Source.instances = [];
    vi.stubGlobal('EventSource', Source);
  });

  afterEach(async () => {
    for (const injector of injectors.splice(0).reverse()) {
      if (!injector.destroyed) injector.destroy();
    }

    await settle();
    election.Channel.peers.clear();
    election.Elector.candidates.clear();
    vi.unstubAllGlobals();
  });

  it('multiplexes simultaneous subscriptions, sends a late join a snapshot, and closes after the last unsubscribe', async () => {
    const coordinator = tab();
    const follower = tab();
    const firstLogs = vi.fn();
    const secondLogs = vi.fn();
    const first = coordinator.service.watchLogs(defaultFilters, () => 'first', firstLogs, vi.fn());
    const second = follower.service.watchLogs({ source: 'nginx', levels: ['WARN'], text: 'busy' }, () => 'second', secondLogs, vi.fn());
    const stopDownloads = follower.service.watchDownloads(vi.fn());

    await settle();
    expect(Source.instances).toHaveLength(1);
    const [source] = Source.instances;

    expect(source.url).toBe('/api/events');
    expect(source.options.withCredentials).toBe(true);
    source.emit('ready', { id: 'one' });
    const request = coordinator.requests.at(-1)!;

    expect(request.downloads).toBe(1);
    expect(request.logs.map(({ source, cursor }) => ({ source, cursor }))).toEqual([
      { source: 'aria2', cursor: 'first' },
      { source: 'nginx', cursor: 'second' },
    ]);
    source.emit('downloads', { generation: 1, data: [download('old')] });
    source.emit('download-updates', { generation: 1, data: [download('new')] });
    source.emit('downloads-removed', { generation: 1, data: ['old'] });
    source.emit('logs', { subscriptionId: request.logs[1].id, page: batch('next') });
    const late = tab();
    const receive = vi.fn();
    const stopLate = late.service.watchDownloads(receive);

    await settle();
    expect(receive).toHaveBeenLastCalledWith([download('new')]);
    expect(firstLogs).not.toHaveBeenCalled();
    expect(secondLogs).toHaveBeenCalledWith(batch('next'));
    expect(Source.instances).toHaveLength(1);
    stopDownloads();
    stopLate();
    first();
    second();
    await settle();
    expect(source.closed).toBe(true);
  });

  it('takes over using the follower cursor even when the old leader received an undelivered batch', async () => {
    const old = tab();
    const next = tab();
    let cursor = 'snapshot';

    next.service.watchLogs(
      defaultFilters,
      () => cursor,
      (page) => (cursor = page.cursor),
      vi.fn(),
    );
    await settle();
    const [first] = Source.instances;

    first.emit('ready', { id: 'one' });
    const id = old.requests.at(-1)!.logs[0].id;

    first.emit('logs', { subscriptionId: id, page: batch('applied') });
    await settle();
    old.injector.destroy();
    first.emit('logs', { subscriptionId: id, page: batch('undelivered') });
    await settle();
    expect(first.closed).toBe(true);
    expect(Source.instances).toHaveLength(2);
    Source.instances[1].emit('ready', { id: 'two' });
    expect(next.requests.at(-1)!.logs[0]).toMatchObject({ id, cursor: 'applied' });
  });

  it('converges if the message-based election temporarily produces a second leader', async () => {
    const first = tab();
    const second = tab();

    first.service.watchDownloads(vi.fn());
    second.service.watchDownloads(vi.fn());
    await settle();
    const candidate = [...election.Elector.candidates].find((elector) => !elector.leader)!;

    candidate.promote();
    await settle();
    expect(Source.instances).toHaveLength(2);
    expect(Source.instances.filter((source) => !source.closed)).toHaveLength(1);
  });

  it('retires the old session when a follower logs out and ignores old stream events', async () => {
    const leader = tab();
    const follower = tab();
    const other = tab('other-session');
    const receive = vi.fn();

    follower.service.watchDownloads(receive);
    other.service.watchDownloads(vi.fn());
    await settle();
    const [first, second] = Source.instances;

    follower.key.set(null);
    await settle();
    expect(leader.expireSession).toHaveBeenCalledOnce();
    expect(other.expireSession).not.toHaveBeenCalled();
    expect([first.closed, second.closed].filter(Boolean)).toHaveLength(1);
    const closed = [first, second].find((source) => source.closed)!;

    closed.emit('downloads', { generation: 1, data: [download('old-session')] });
    expect(receive).not.toHaveBeenCalled();
  });

  it('requires a fresh Logs subscription after switching authenticated sessions', async () => {
    const owner = tab();

    owner.service.watchLogs(defaultFilters, () => 'old-cursor', vi.fn(), vi.fn());
    await settle();
    owner.key.set('new-session');
    await settle();
    expect(Source.instances[0].closed).toBe(true);
    expect(Source.instances).toHaveLength(1);
    expect(owner.service.sessionReset()).toEqual({ authenticated: true });
    owner.service.watchLogs(defaultFilters, () => 'new-cursor', vi.fn(), vi.fn());
    Source.instances[1].emit('ready', { id: 'new' });
    expect(owner.requests.at(-1)?.logs.map((log) => log.cursor)).toEqual(['new-cursor']);
  });

  it('confirms the session after a disconnect and uses the history fallback without EventSource', async () => {
    const old = tab();

    old.refreshSession.mockResolvedValue(false);
    old.service.watchLogs(defaultFilters, () => 'snapshot', vi.fn(), vi.fn());
    await settle();
    Source.instances[0].onerror?.();
    await settle();
    expect(old.refreshSession).toHaveBeenCalledOnce();
    expect(old.expireSession).toHaveBeenCalledOnce();
    expect(Source.instances[0].closed).toBe(true);
    vi.stubGlobal('EventSource', undefined);
    const fallback = tab('fallback');

    fallback.service.watchDownloads(vi.fn());
    await settle();
    expect(fallback.service.state()).toBe('unavailable');
    expect(Source.instances).toHaveLength(1);
  });
});
