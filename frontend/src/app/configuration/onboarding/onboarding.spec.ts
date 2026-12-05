import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { By } from '@angular/platform-browser';
import { EditorView } from '@codemirror/view';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom, map, Observable, of } from 'rxjs';
import { DEFAULT_ARR_TITLE_TEMPLATE } from '../fields/arr-settings-fields/arr.models';
import { Settings } from '../settings/settings.models';
import { ApiClient } from '../../core/http/api-client';
import { AuthService } from '../../core/auth/auth.service';
import { AppLanguage, I18nService } from '../../core/i18n/i18n.service';
import { OnboardingPage } from './onboarding';
import en from '../../../../public/i18n/en-US.json';

describe('Onboarding wizard', () => {
  const settings = (): Settings => ({
    username: 'fixture',
    locale: 'pt-BR',
    maxConcurrentDownloads: 2,
    configurationRevision: 4,
    storageRoot: '/media',
    onboardingCompleted: false,
    organization: {
      revision: 1,
      categories: {
        MOVIE: {
          folderTemplate: '{title}[ {providerId}]',
          defaultDestinationId: 'movie-hdd',
          destinations: [{ id: 'movie-hdd', name: 'HDD', path: '/hdd/movies' }],
        },
        SERIES: {
          folderTemplate: '{title}/Season {season:02}',
          defaultDestinationId: 'series-hdd',
          destinations: [{ id: 'series-hdd', name: 'HDD', path: '/hdd/series' }],
        },
        ANIME: {
          folderTemplate: '{title}/Season {season:02}',
          defaultDestinationId: 'anime-hdd',
          destinations: [{ id: 'anime-hdd', name: 'HDD', path: '/hdd/anime' }],
        },
      },
    },
    transfer: {
      split: 4,
      maxConnectionPerServer: 2,
      minSplitSizeMib: 16,
      maxTries: 5,
      retryWaitSeconds: 3,
      fileAllocation: 'PREALLOC',
      ipv6Enabled: true,
    },
  });
  const api = { get: vi.fn(), post: vi.fn() };
  const auth = { refreshSession: vi.fn(async () => true) };
  const router = { navigate: vi.fn(async () => true) };
  const i18n = {
    setLanguage: vi.fn<(language: string) => Observable<void>>(() => of(void 0)),
    currentLanguage: vi.fn<() => AppLanguage>(() => 'pt-BR'),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation(async (path: string) => {
      if (path === '/settings') return settings();
      if (path === '/settings/stream-badges/defaults') return { streamBadgeJson: '{"imports":[]}' };

      return [];
    });
    api.post.mockResolvedValue({ valid: true, errors: {} });
    i18n.setLanguage.mockImplementation(() => of(void 0));
    i18n.currentLanguage.mockReturnValue('pt-BR');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ApiClient, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
        { provide: I18nService, useValue: i18n },
      ],
    });
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  it('shows one step with one advance action and keeps integrations in the draft', async () => {
    const fixture = TestBed.createComponent(OnboardingPage);

    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;

    await vi.waitFor(() => expect(page.draft).not.toBeNull());
    fixture.detectChanges();
    page.metadataRows[0].manifestUrl = 'https://metadata/manifest.json';
    page.searchRows = [{ manifestUrl: 'https://addon.example/config/manifest.json', enabled: true }];
    expect(fixture.nativeElement.querySelectorAll('.wizard-footer button')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('#setup-language')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#setup-metadata-0')).toBeNull();
    await page.advance();
    fixture.detectChanges();
    expect(api.post).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('#setup-metadata-0')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#setup-language')).toBeNull();

    for (let index = 0; index < 2; index++) await page.advance();

    expect(page.steps[page.step()]).toBe('storage');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#setup-transfer-lowest-speed-enabled')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#setup-transfer-lowest-speed')).toBeNull();
    await page.advance();
    fixture.detectChanges();
    expect(page.steps[page.step()]).toBe('arr');
    expect(fixture.nativeElement.querySelector('app-arr-settings-fields input[type="checkbox"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.wizard-footer').textContent).toContain('KZ.SAVE_COMPLETE_SETUP');
    expect(api.post.mock.calls.every(([path]) => path === '/setup/validate' || path === '/settings/organization/preview')).toBe(true);
    expect(page.payload()).not.toHaveProperty('providers');
    expect(page.payload().settings).not.toHaveProperty('defaultProvider');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.wizard-footer button')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('#setup-token-TORBOX')).toBeNull();
    expect(page.payload().settings.organization.categories.MOVIE.destinations).toHaveLength(1);
    expect(page.payload().settings).not.toHaveProperty('jellyfin');
    expect(page.payload().arr).toBeUndefined();
  });

  it('includes optional Arr settings only in the onboarding draft submission', async () => {
    const defaults = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}'));
    const page = TestBed.createComponent(OnboardingPage).componentInstance;

    await page.ngOnInit();
    defaults.mockRestore();
    expect(page.defaultArr.baseUrl).toBe(window.location.origin);
    page.step.set(page.steps.indexOf('arr'));
    page.draft!.arr = {
      enabled: true,
      baseUrl: 'http://dmdl:8080',
      apiKey: 'fixture-generated-key',
    };
    expect(api.post).not.toHaveBeenCalled();
    await page.complete();
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      '/setup/complete',
      expect.objectContaining({
        draft: expect.objectContaining({ arr: page.draft!.arr }),
      }),
    );
  });

  it('requires both Arr fields when enabled and can fill the key using the generator', async () => {
    const fixture = TestBed.createComponent(OnboardingPage);

    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;

    await vi.waitFor(() => expect(page.draft).not.toBeNull());
    page.step.set(page.steps.length - 1);
    fixture.detectChanges();
    await fixture.whenStable();
    const finish = fixture.nativeElement.querySelector('.wizard-footer button') as HTMLButtonElement;

    expect(finish.disabled).toBe(false);

    const checkbox = fixture.nativeElement.querySelector('app-arr-settings-fields input[type=checkbox]') as HTMLInputElement;

    checkbox.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(finish.disabled).toBe(true);
    await page.complete();
    expect(api.post).not.toHaveBeenCalled();

    (fixture.nativeElement.querySelector('app-arr-settings-fields p-button button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const key = page.payload().arr!.apiKey;

    expect(key).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(key).toMatch(/[a-z]/);
    expect(key).toMatch(/[A-Z]/);
    expect(key).toMatch(/\d/);
    expect(key).toMatch(/[-_]/);
    expect(finish.disabled).toBe(false);

    const format: HTMLElement = fixture.nativeElement.querySelector('#setup-arr-title-template');
    const editor = EditorView.findFromDOM(format)!;

    expect(editor.state.doc.toString()).toBe(DEFAULT_ARR_TITLE_TEMPLATE);
    expect(format.getAttribute('aria-multiline')).toBe('true');
    const sample = 'Fake movie to help 2026 Hybrid MULTI 2160p WEB-DL DV HDR DDP5 1 Atmos H265-AOC';
    const custom = '{{release}} [{{debrid}}]';

    api.post.mockImplementation(async (path: string, body: { titleTemplate?: string }) => {
      if (path !== '/settings/arr/title-preview') return { valid: true, errors: {} };

      return body.titleTemplate === custom
        ? { cached: `${sample} [Torbox]`, uncached: `${sample} [Torbox]` }
        : {
            cached: `#1 ⚡Torrentio (Torbox) - ${sample}`,
            uncached: `#1 Torrentio (Torbox) 👤 27 - ${sample}`,
          };
    });
    const previews = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.arr-format-preview code'), (element) => element.textContent);

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previews()).toEqual([`#1 ⚡Torrentio (Torbox) - ${sample}`, `#1 Torrentio (Torbox) 👤 27 - ${sample}`]);
    });
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: custom } });
    fixture.detectChanges();
    expect(page.payload().arr?.titleTemplate).toBe(custom);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previews()).toEqual([`${sample} [Torbox]`, `${sample} [Torbox]`]);
    });
    expect(api.post).toHaveBeenCalledWith('/settings/arr/title-preview', { titleTemplate: custom });
    fixture.nativeElement.querySelector('.arr-format-actions button').click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.payload().arr?.titleTemplate).toBe(DEFAULT_ARR_TITLE_TEMPLATE);
    expect(editor.state.doc.toString()).toBe(DEFAULT_ARR_TITLE_TEMPLATE);

    const url = fixture.nativeElement.querySelector('#setup-arr-base-url') as HTMLInputElement;

    url.value = '   ';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(finish.disabled).toBe(true);
    checkbox.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.payload().arr?.enabled).toBe(false);
    expect(finish.disabled).toBe(false);
  });

  it('edits and restores badge JSON in draft and submits it only at completion', async () => {
    const fixture = TestBed.createComponent(OnboardingPage);

    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;

    await vi.waitFor(() => expect(page.draft).not.toBeNull());
    page.step.set(page.steps.indexOf('search'));
    fixture.detectChanges();
    await fixture.whenStable();
    const editor = fixture.nativeElement.querySelector('#setup-badge-json') as HTMLTextAreaElement;

    editor.value = '{"filters":[{"name":"HEVC","pattern":"hevc"}]}';
    editor.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(page.payload().settings.streamBadgeJson).toBe(editor.value);
    expect(api.post).not.toHaveBeenCalled();
    fixture.debugElement.query(By.css('app-stream-badge-fields button')).nativeElement.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.payload().settings.streamBadgeJson).toBe(page.defaultBadges);
    expect(api.post).not.toHaveBeenCalled();
    await page.complete();
    expect(api.post).toHaveBeenCalledWith(
      '/setup/complete',
      expect.objectContaining({
        draft: expect.objectContaining({
          settings: expect.objectContaining({ streamBadgeJson: page.defaultBadges }),
        }),
      }),
    );
  });
  it('keeps an invalid step and preserves user input', async () => {
    const page = TestBed.createComponent(OnboardingPage).componentInstance;

    await page.ngOnInit();
    page.step.set(page.steps.indexOf('metadata'));
    page.metadataRows[0].manifestUrl = 'https://invalid/manifest.json';
    api.post.mockResolvedValue({
      valid: false,
      errors: { 'metadata.0.manifestUrl': 'KZ.INVALID_CONFIGURATION' },
    });
    await page.advance();
    expect(page.steps[page.step()]).toBe('metadata');
    expect(page.metadataRows[0].manifestUrl).toBe('https://invalid/manifest.json');
    expect(page.errors()['metadata.0.manifestUrl']).toBeTruthy();
  });

  it('shows translated missing-resource causes beside the failing URL fields and keeps the draft', async () => {
    const translate = TestBed.inject(TranslateService);

    translate.setTranslation('en-US', en);
    await firstValueFrom(translate.use('en-US'));
    const fixture = TestBed.createComponent(OnboardingPage);

    fixture.detectChanges();
    const page = fixture.componentInstance;

    await vi.waitFor(() => expect(page.draft).not.toBeNull());
    page.step.set(page.steps.indexOf('metadata'));
    page.metadataRows[0].manifestUrl = 'https://catalog-only/manifest.json';
    api.post.mockResolvedValueOnce({
      valid: false,
      errors: { 'metadata.0.manifestUrl': 'KZ.ADDON_MISSING_META' },
    });
    await page.advance();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#setup-metadata-error-0').textContent).toContain(en.KZ.ADDON_MISSING_META);
    expect(page.steps[page.step()]).toBe('metadata');
    expect(page.metadataRows[0].manifestUrl).toBe('https://catalog-only/manifest.json');

    page.step.set(page.steps.indexOf('search'));
    page.searchRows = [
      { manifestUrl: 'https://streams/manifest.json', enabled: true, name: '' },
      { manifestUrl: 'https://no-stream/manifest.json', enabled: false, name: '' },
    ];
    fixture.detectChanges();
    api.post.mockResolvedValueOnce({
      valid: false,
      errors: { 'search.1.manifestUrl': 'KZ.ADDON_MISSING_STREAM' },
    });
    await page.advance();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#setup-source-error-1').textContent).toContain(en.KZ.ADDON_MISSING_STREAM);
    expect(fixture.nativeElement.querySelector('#setup-source-error-0')).toBeNull();
    expect(page.steps[page.step()]).toBe('search');
    expect(page.searchRows[1].manifestUrl).toBe('https://no-stream/manifest.json');
  });

  it('adds and removes named search addons explicitly without intermediate saves', async () => {
    const fixture = TestBed.createComponent(OnboardingPage);

    fixture.detectChanges();
    const page = fixture.componentInstance;

    await vi.waitFor(() => expect(page.draft).not.toBeNull());
    page.step.set(page.steps.indexOf('search'));
    fixture.detectChanges();
    const url = fixture.nativeElement.querySelector('#setup-source-0') as HTMLInputElement;

    url.value = 'https://addon.example/stremio/config';
    url.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.searchRows).toHaveLength(1);
    expect(fixture.nativeElement.querySelectorAll('.source-fields')).toHaveLength(1);
    page.searchRows[0].name = 'AIOStreams';
    page.metadataRows[0].name = 'My AIOMetadata';
    fixture.debugElement.query(By.css('p-button[icon="pi pi-plus"]')).triggerEventHandler('onClick');
    fixture.detectChanges();
    expect(page.searchRows).toHaveLength(2);
    expect(page.payload().search).toHaveLength(2);
    expect(page.payload().search[0].name).toBe('AIOStreams');
    expect(page.payload().metadata[0].name).toBe('My AIOMetadata');
    expect(api.post).not.toHaveBeenCalled();
    const first = page.searchRows[0];

    fixture.debugElement.queryAll(By.css('p-button[icon="pi pi-trash"]'))[1].triggerEventHandler('onClick');
    fixture.detectChanges();
    expect(page.searchRows).toEqual([first]);
    expect(fixture.nativeElement.querySelector('.wizard-footer').textContent).toContain('KZ.NEXT_STEP');
    api.post.mockResolvedValue({
      valid: false,
      errors: { 'search.0.manifestUrl': 'KZ.ADDON_NOT_FOUND' },
    });
    await page.advance();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#setup-source-error-0').textContent).toContain('KZ.ADDON_NOT_FOUND');
    expect(page.steps[page.step()]).toBe('search');
    expect(page.searchRows[0]).toBe(first);
  });

  it('initializes the draft with the active browser language', async () => {
    i18n.currentLanguage.mockReturnValue('en-US');
    const page = TestBed.createComponent(OnboardingPage).componentInstance;

    await page.ngOnInit();
    expect(page.draft!.settings.locale).toBe('en-US');
    expect(i18n.setLanguage).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('translates language selection immediately and finishes on the optional Arr step', async () => {
    const translate = TestBed.inject(TranslateService);

    translate.setTranslation('pt-BR', { KZ: { INTERFACE_LANGUAGE: 'Idioma da interface', NEXT_STEP: 'Avançar' } });
    translate.setTranslation('en-US', { KZ: { INTERFACE_LANGUAGE: 'Interface language', NEXT_STEP: 'Next' } });
    await firstValueFrom(translate.use('pt-BR'));
    i18n.setLanguage.mockImplementation((language) => translate.use(language).pipe(map(() => void 0)));
    const fixture = TestBed.createComponent(OnboardingPage);

    fixture.detectChanges();
    const page = fixture.componentInstance;

    await vi.waitFor(() => expect(page.draft).not.toBeNull());
    fixture.detectChanges();
    fixture.debugElement.query(By.css('p-select[inputId="setup-language"]')).triggerEventHandler('ngModelChange', 'en-US');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('label[for="setup-language"]').textContent).toBe('Interface language');
    expect(fixture.nativeElement.querySelector('.wizard-footer').textContent).toContain('Next');
    expect(page.draft!.settings.locale).toBe('en-US');
    expect(page.step()).toBe(0);
    expect(api.post).not.toHaveBeenCalled();

    page.step.set(page.steps.length - 1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#setup-language')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-arr-settings-fields')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.wizard-footer').textContent).toContain('KZ.SAVE_COMPLETE_SETUP');
    expect(page.steps).toEqual(['general', 'metadata', 'search', 'storage', 'arr']);
    expect(page.draft!.settings.locale).toBe('en-US');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('retains failed final submissions and retries with the same identifier while preventing duplicate activation', async () => {
    const page = TestBed.createComponent(OnboardingPage).componentInstance;

    await page.ngOnInit();
    page.step.set(page.steps.indexOf('storage'));
    api.post.mockRejectedValueOnce({
      error: { error: 'KZ.SETUP_INVALID', errors: { storage: 'KZ.INVALID_CONFIGURATION' } },
    });
    await page.complete();
    const first = api.post.mock.calls[0][1];

    expect(page.error()).toBe('KZ.SETUP_INVALID');
    const pending = page.complete();

    await page.complete();
    await pending;
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(api.post.mock.calls[1][1].submissionId).toBe(first.submissionId);
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/discovery']);
  });
});
