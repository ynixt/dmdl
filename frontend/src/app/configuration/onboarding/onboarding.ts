import { Component, ChangeDetectorRef, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { SelectModule } from '@openng/optimus-ui/select';
import { firstValueFrom } from 'rxjs';
import { SetupSearch } from '../addons/addon.models';
import { DEFAULT_ARR_SETTINGS } from '../fields/arr-settings-fields/arr.models';
import { OnboardingApi } from './onboarding.api';
import { OnboardingDraft } from './onboarding.models';
import { SettingsApi } from '../settings/settings.api';
import { Category, Content } from '../../media/media.models';
import { SecretInputComponent } from '../../shared/secret-input/secret-input';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService, injectLanguageOptions, toSupportedLanguage } from '../../core/i18n/i18n.service';
import { StorageFieldsComponent } from '../fields/storage-fields/storage-fields';
import { TransferFieldsComponent } from '../fields/transfer-fields/transfer-fields';
import { StreamBadgeFieldsComponent } from '../fields/stream-badge-fields/stream-badge-fields';
import { ArrSettingsFieldsComponent } from '../fields/arr-settings-fields/arr-settings-fields';
import { suggestArrBaseUrl } from '../fields/arr-settings-fields/arr-base-url';

@Component({
  selector: 'app-onboarding',
  imports: [
    FormsModule,
    TranslatePipe,
    ButtonModule,
    InputTextModule,
    SelectModule,
    StorageFieldsComponent,
    TransferFieldsComponent,
    StreamBadgeFieldsComponent,
    SecretInputComponent,
    ArrSettingsFieldsComponent,
  ],
  templateUrl: './onboarding.html',
  styleUrls: ['../../shared/styles/debrid.scss', '../wizard.scss'],
})
export class OnboardingPage implements OnInit {
  private readonly settingsApi = inject(SettingsApi);
  private readonly onboardingApi = inject(OnboardingApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly errors = signal<Record<string, string>>({});
  readonly step = signal(0);
  readonly previews = signal<Record<string, string>>({});
  private previewRevision = 0;
  readonly steps = ['general', 'metadata', 'search', 'storage', 'arr'];
  defaultArr = DEFAULT_ARR_SETTINGS;
  readonly languages = injectLanguageOptions();
  searchRows: SetupSearch[] = [this.emptySource()];
  metadataRows: SetupSearch[] = [this.emptySource()];
  draft: OnboardingDraft | null = null;
  revision = 0;
  defaultBadges = '';
  private submissionId = crypto.randomUUID();
  private submittedPayload = '';

  async ngOnInit(): Promise<void> {
    await this.run(async () => {
      const [settings, badges, suggestedBaseUrl] = await Promise.all([
        this.settingsApi.load(),
        this.settingsApi.badgeDefaults(),
        suggestArrBaseUrl(),
      ]);

      if (settings.onboardingCompleted) {
        await this.auth.refreshSession();
        await this.router.navigate(['/discovery']);

        return;
      }

      this.revision = settings.configurationRevision;
      this.defaultArr = { ...DEFAULT_ARR_SETTINGS, baseUrl: suggestedBaseUrl };
      this.defaultBadges = JSON.stringify(JSON.parse(badges.streamBadgeJson), null, 2);
      this.draft = {
        settings: {
          locale: this.i18n.currentLanguage(),
          streamBadgeJson: settings.streamBadgeJson ? JSON.stringify(JSON.parse(settings.streamBadgeJson), null, 2) : this.defaultBadges,
          maxConcurrentDownloads: settings.maxConcurrentDownloads,
          organization: settings.organization,
          transfer: settings.transfer,
        },
        metadata: [],
        search: [],
      };
    });
  }

  async changeLanguage(locale: string): Promise<void> {
    const language = toSupportedLanguage(locale);

    if (!language || !this.draft) return;
    this.draft.settings.locale = language;

    try {
      await firstValueFrom(this.i18n.setLanguage(language));
    } catch {
      this.error.set('KZ.REQUEST_FAILED');
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  addSource(): void {
    this.searchRows.push(this.emptySource());
  }

  addMetadataSource(): void {
    this.metadataRows.push(this.emptySource());
  }

  removeMetadataSource(index: number): void {
    this.metadataRows.splice(index, 1);
    this.errors.set({});
  }

  moveMetadataSource(index: number, direction: number): void {
    const other = index + direction;

    if (other < 0 || other >= this.metadataRows.length) return;
    [this.metadataRows[index], this.metadataRows[other]] = [this.metadataRows[other], this.metadataRows[index]];
    this.errors.set({});
  }

  removeSource(index: number): void {
    this.searchRows.splice(index, 1);
    this.errors.set({});
  }

  private emptySource(): SetupSearch {
    return { name: '', manifestUrl: '', enabled: true };
  }

  payload(): OnboardingDraft {
    const draft = this.draft!;

    return {
      ...draft,
      settings: { ...draft.settings, organization: draft.settings.organization },
      metadata: this.metadataRows,
      search: this.searchRows,
    };
  }

  async advance(): Promise<void> {
    if (this.busy() || !this.draft) return;
    const step = this.steps[this.step()];

    if (step === 'general') {
      this.step.update((index) => index + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      return;
    }

    await this.run(async () => {
      const result = await this.onboardingApi.validate({
        step,
        draft: this.payload(),
      });

      this.errors.set(result.errors);

      if (!result.valid) return;
      this.step.update((step) => step + 1);

      if (this.steps[this.step()] === 'storage') await this.refreshPreviews();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  canComplete(): boolean {
    const arr = this.draft?.arr ?? this.defaultArr;

    return !arr.enabled || (!!arr.baseUrl.trim() && !!arr.apiKey.trim());
  }

  async complete(): Promise<void> {
    if (this.busy() || !this.draft || !this.canComplete()) return;
    await this.run(async () => {
      const draft = this.payload();
      const fingerprint = JSON.stringify(draft);

      if (this.submittedPayload && this.submittedPayload !== fingerprint) this.submissionId = crypto.randomUUID();
      this.submittedPayload = fingerprint;
      await this.onboardingApi.complete({
        draft,
        expectedRevision: this.revision,
        submissionId: this.submissionId,
      });
      await this.auth.refreshSession();
      await this.router.navigate(['/discovery']);
    });
  }

  errorEntries(): [string, string][] {
    return Object.entries(this.errors()).filter(
      ([field]) => !/^(metadata|search)\.\d+\.manifestUrl$/.test(field) && !field.startsWith('arr.'),
    );
  }

  async refreshPreviews(): Promise<void> {
    if (!this.draft) return;
    const revision = ++this.previewRevision;
    const organization = this.draft.settings.organization;
    const categories: Category[] = ['MOVIE', 'SERIES', 'ANIME'];
    const paths: Record<string, string> = {};

    await Promise.all(
      categories.map(async (category) => {
        if (!organization.categories[category].destinations.length) return;
        const episodic = category !== 'MOVIE';
        const content: Content = {
          identity: {
            sourceId: '00000000-0000-0000-0000-000000000001',
            sourceRevision: 1,
            resourceType: episodic ? 'series' : 'movie',
            contentId: 'preview',
            mappedIds: { tvdb: '81189', tmdb: '1396' },
            ...(episodic ? { videoId: 'preview:1:1' } : {}),
          },
          category,
          title: 'Example',
          year: 2024,
          ...(episodic ? { season: 1, episode: 1 } : {}),
        };

        try {
          const result = await this.settingsApi.previewOrganization({
            organization,
            content,
            originalFileName: 'Example.Release.2160p.H265.HDR.Atmos.mkv',
          });

          if (result.path) paths[category] = result.path;
        } catch {
          /* Invalid draft fields are reported by step validation. */
        }
      }),
    );

    if (revision === this.previewRevision) this.previews.set(paths);
    this.changeDetector.markForCheck();
  }

  errorLabel(field: string): string {
    if (field.startsWith('storage.')) return 'KZ.CATEGORY_' + field.split('.')[1];
    if (field.startsWith('metadata')) return 'KZ.METADATA_ADDON';
    if (field.startsWith('search')) return 'KZ.SEARCH_ADDONS';

    return 'KZ.ORGANIZATION';
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.errors.set({});

    try {
      await action();
    } catch (error) {
      const response = (error as { error?: { error?: string; errors?: Record<string, string> } }).error;

      this.error.set(response?.error ?? 'KZ.REQUEST_FAILED');
      const errors = response?.errors ?? {};

      this.errors.set(errors);
      const firstField = Object.keys(errors)[0]?.split('.')[0];
      const targetStep = this.steps.indexOf(firstField ?? '');

      if (targetStep >= 0) this.step.set(targetStep);
    } finally {
      this.busy.set(false);
      this.changeDetector.markForCheck();
    }
  }
}
