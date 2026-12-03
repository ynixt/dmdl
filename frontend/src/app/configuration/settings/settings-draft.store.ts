import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Addon, SearchAddonInput } from '../addons/addon.models';
import { AddonsApi } from '../addons/addons.api';
import { ArrSettings, DEFAULT_ARR_SETTINGS } from '../fields/arr-settings-fields/arr.models';
import { Webhook } from './settings-webhooks-tab/webhook.models';
import { WebhooksApi } from './settings-webhooks-tab/webhooks.api';
import { SettingsApi } from './settings.api';
import { Organization, Transfer, FinalizationChecks } from './settings.models';
import { AppLanguage, I18nService, toSupportedLanguage } from '../../core/i18n/i18n.service';
import { suggestArrBaseUrl } from '../fields/arr-settings-fields/arr-base-url';

export type SettingsTab = 'general' | 'security' | 'metadata' | 'search' | 'storage' | 'webhooks' | 'arr';

interface GeneralDraft {
  locale: AppLanguage;
}

export interface MetadataDraft {
  addon: { name: string; manifestUrl: string };
}
export interface SearchDraft {
  addons: SearchAddonInput[];
  streamBadgeJson: string;
}
export const DEFAULT_FINALIZATION: FinalizationChecks = {
  hashDownloadedFile: true,
  verifyCopy: false,
  verifyPlacedFile: false,
};
export interface StorageDraft {
  organization: Organization;
  transfer: Transfer;
  finalization: FinalizationChecks;
  maxConcurrentDownloads: number;
}
export interface WebhooksDraft {
  items: Webhook[];
}
export const equal = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);
const clone = <T>(value: T): T => structuredClone(value);

export class SettingsSlice<T extends object> {
  readonly baseline;
  readonly draft;
  readonly dirty = computed(() => !equal(this.baseline(), this.draft()));
  readonly saving = signal(false);
  readonly errors = signal<Record<string, string>>({});
  readonly error = signal('');
  readonly message = signal('');

  constructor(initial: T) {
    this.baseline = signal(clone(initial));
    this.draft = signal(clone(initial));
  }

  initialize(value: T): void {
    this.baseline.set(clone(value));
    this.draft.set(clone(value));
  }

  patch(value: Partial<T>): void {
    this.draft.update((current) => ({ ...current, ...value }));
    this.message.set('');
  }

  touch(): void {
    this.patch({});
  }

  // Commit only the successful part of a multi-request save, leaving other drafts intact.
  commit(value: Partial<T>): void {
    this.baseline.update((current) => ({ ...current, ...clone(value) }));
    this.draft.update((current) => ({ ...current, ...clone(value) }));
  }
}

@Injectable()
export class SettingsDraftStore {
  private readonly settingsApi = inject(SettingsApi);
  private readonly addonsApi = inject(AddonsApi);
  private readonly webhooksApi = inject(WebhooksApi);
  private readonly i18n = inject(I18nService);
  readonly loaded = signal(false);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly defaultBadges = signal('');
  readonly general = new SettingsSlice<GeneralDraft>({ locale: this.i18n.currentLanguage() });
  readonly metadata = new SettingsSlice<MetadataDraft>({
    addon: { name: '', manifestUrl: '' },
  });
  readonly search = new SettingsSlice<SearchDraft>({ addons: [], streamBadgeJson: '' });
  readonly storage = new SettingsSlice<StorageDraft>({
    organization: {
      revision: 1,
      categories: {
        MOVIE: { folderTemplate: '', destinations: [], defaultDestinationId: null },
        SERIES: { folderTemplate: '', destinations: [], defaultDestinationId: null },
        ANIME: { folderTemplate: '', destinations: [], defaultDestinationId: null },
      },
    },
    maxConcurrentDownloads: 1,
    transfer: {
      split: 1,
      maxConnectionPerServer: 1,
      minSplitSizeMib: 16,
      maxTries: 5,
      retryWaitSeconds: 3,
      fileAllocation: 'PREALLOC',
      ipv6Enabled: false,
    },
    finalization: { ...DEFAULT_FINALIZATION },
  });
  readonly webhooks = new SettingsSlice<WebhooksDraft>({ items: [] });
  readonly arr = new SettingsSlice<ArrSettings>(DEFAULT_ARR_SETTINGS);
  readonly anyDirty = computed(
    () =>
      this.general.dirty() ||
      this.metadata.dirty() ||
      this.search.dirty() ||
      this.storage.dirty() ||
      this.webhooks.dirty() ||
      this.arr.dirty(),
  );

  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');

    try {
      const [settings, addons, badges, webhooks, arr, suggestedBaseUrl] = await Promise.all([
        this.settingsApi.load(),
        this.addonsApi.list(),
        this.settingsApi.badgeDefaults(),
        this.webhooksApi.list(),
        this.settingsApi.loadArr(),
        suggestArrBaseUrl(),
      ]);

      this.defaultBadges.set(this.pretty(badges.streamBadgeJson));
      this.general.initialize({ locale: toSupportedLanguage(settings.locale) ?? this.i18n.currentLanguage() });
      this.metadata.initialize({
        addon: this.metadataValue(addons.metadata),
      });
      this.search.initialize({
        addons: this.searchValue(addons.search),
        streamBadgeJson: this.pretty(settings.streamBadgeJson ?? badges.streamBadgeJson),
      });
      this.storage.initialize({
        organization: settings.organization,
        transfer: settings.transfer,
        finalization: settings.finalization ?? { ...DEFAULT_FINALIZATION },
        maxConcurrentDownloads: settings.maxConcurrentDownloads,
      });
      this.webhooks.initialize({ items: webhooks.map((webhook) => this.webhookValue(webhook)) });
      this.arr.initialize({ ...arr, baseUrl: arr.baseUrl || suggestedBaseUrl });
      this.loaded.set(true);
    } catch (error) {
      this.loadError.set(this.response(error).error ?? 'KZ.REQUEST_FAILED');
    } finally {
      this.loading.set(false);
    }
  }

  saveGeneral(): Promise<void> {
    return this.run(this.general, async () => {
      const { locale } = this.general.draft();
      const settings = await this.settingsApi.save({ locale });
      const savedLanguage = toSupportedLanguage(settings.locale) ?? locale;

      await firstValueFrom(this.i18n.setLanguage(savedLanguage));
      this.general.commit({ locale: savedLanguage });
    });
  }

  saveMetadata(): Promise<void> {
    return this.run(this.metadata, async () => {
      const value = clone(this.metadata.draft());

      if (!equal(value.addon, this.metadata.baseline().addon)) {
        const response = await this.addonsApi.saveMetadata(value.addon);

        this.metadata.commit({ addon: this.metadataValue(response.metadata) });
      }
    });
  }

  saveSearch(): Promise<void> {
    return this.run(this.search, async () => {
      const value = clone(this.search.draft());

      if (!equal(value.addons, this.search.baseline().addons)) {
        const addons = await this.addonsApi.saveSearch(value.addons);

        this.search.commit({ addons: this.searchValue(addons.search) });
      }

      if (value.streamBadgeJson !== this.search.baseline().streamBadgeJson) {
        const settings = await this.settingsApi.save({
          streamBadgeJson: value.streamBadgeJson,
        });

        this.search.commit({
          streamBadgeJson: this.pretty(settings.streamBadgeJson ?? value.streamBadgeJson),
        });
      }
    });
  }

  saveStorage(): Promise<void> {
    return this.run(this.storage, async () => {
      const value = clone(this.storage.draft());
      const settings = await this.settingsApi.save({
        ...(!equal(value.organization, this.storage.baseline().organization) ? { organization: value.organization } : {}),
        transfer: value.transfer,
        finalization: value.finalization,
        maxConcurrentDownloads: value.maxConcurrentDownloads,
      });

      this.storage.commit({
        organization: settings.organization,
        transfer: settings.transfer,
        finalization: settings.finalization ?? { ...DEFAULT_FINALIZATION },
        maxConcurrentDownloads: settings.maxConcurrentDownloads,
      });
    });
  }

  /** Saves the whole webhook list at once; the server rejects it entirely when any webhook is invalid. */
  saveWebhooks(): Promise<void> {
    return this.run(this.webhooks, async () => {
      const saved = await this.webhooksApi.save(clone(this.webhooks.draft().items));

      this.webhooks.commit({ items: saved.map((webhook) => this.webhookValue(webhook)) });
    });
  }

  saveArr(): Promise<void> {
    return this.run(this.arr, async () => {
      const settings = await this.settingsApi.saveArr(this.arr.draft());

      this.arr.commit(settings);
    });
  }

  async run<T extends object>(slice: SettingsSlice<T>, action: () => Promise<void>, success = 'KZ.SAVED'): Promise<void> {
    if (slice.saving()) return;
    slice.saving.set(true);
    slice.errors.set({});
    slice.error.set('');
    slice.message.set('');

    try {
      await action();
      slice.message.set(success);
    } catch (error) {
      const response = this.response(error);

      slice.error.set(response.error ?? 'KZ.REQUEST_FAILED');
      slice.errors.set(response.errors ?? {});
    } finally {
      slice.saving.set(false);
    }
  }

  private response(error: unknown): { error?: string; errors?: Record<string, string> } {
    return (error as { error?: { error?: string; errors?: Record<string, string> } })?.error ?? {};
  }

  private pretty(value: string): string {
    return JSON.stringify(JSON.parse(value), null, 2);
  }

  private webhookValue(webhook: Webhook): Webhook {
    return {
      id: webhook.id,
      name: webhook.name,
      method: webhook.method,
      url: webhook.url,
      headers: webhook.headers.map(({ name, value }) => ({ name, value })),
      bodyMode: webhook.bodyMode,
      body: webhook.body ?? '',
      events: [...webhook.events],
      manual: webhook.manual,
      enabled: webhook.enabled,
    };
  }

  private metadataValue(addon?: Addon): MetadataDraft['addon'] {
    return { name: addon?.name ?? '', manifestUrl: addon?.manifestUrl ?? '' };
  }

  private searchValue(addons: Addon[]): SearchAddonInput[] {
    return addons.map(({ id, name, manifestUrl, enabled }) => ({ id, name, manifestUrl, enabled }));
  }
}
