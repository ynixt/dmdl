import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom, of } from 'rxjs';
import en from '../../../../public/i18n/en-US.json';
import pt from '../../../../public/i18n/pt-BR.json';
import es from '../../../../public/i18n/es-ES.json';
import zh from '../../../../public/i18n/zh-CN.json';
import { DEFAULT_LANGUAGE, I18nService, injectLanguageOptions } from './i18n.service';

it('reorders language options by their translated labels when the interface language changes', async () => {
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  const translate = TestBed.inject(TranslateService);

  translate.setTranslation('en-US', en);
  translate.setTranslation('pt-BR', pt);
  translate.setTranslation('es-ES', es);
  translate.setTranslation('zh-CN', zh);
  const options = TestBed.runInInjectionContext(injectLanguageOptions);

  await firstValueFrom(translate.use('en-US'));
  expect(options().map(({ label }) => label)).toEqual(['Brazilian Portuguese', 'English', 'Simplified Chinese', 'Spanish']);
  await firstValueFrom(translate.use('pt-BR'));
  expect(options().map(({ label }) => label)).toEqual(['Chinês simplificado', 'Espanhol', 'Inglês', 'Português brasileiro']);
  await firstValueFrom(translate.use('es-ES'));
  expect(options().map(({ label }) => label)).toEqual(['Chino simplificado', 'Español', 'Inglés', 'Portugués brasileño']);
  await firstValueFrom(translate.use('zh-CN'));
  expect(options().map(({ label }) => label)).toEqual(['巴西葡萄牙语', '简体中文', '西班牙语', '英语']);
});

describe('Browser language defaults', () => {
  const storageKey = 'dmdl.language';
  const translate = {
    addLangs: vi.fn(),
    use: vi.fn(() => of({})),
    getBrowserCultureLang: vi.fn<() => string | undefined>(),
    getBrowserLang: vi.fn<() => string | undefined>(),
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    translate.getBrowserCultureLang.mockReturnValue(undefined);
    translate.getBrowserLang.mockReturnValue(undefined);
    TestBed.configureTestingModule({
      providers: [{ provide: TranslateService, useValue: translate }],
    });
  });

  afterEach(() => localStorage.clear());

  it.each([
    ['pt-BR', 'pt-BR'],
    ['pt-PT', 'pt-BR'],
    ['PT-br', 'pt-BR'],
    ['en-US', 'en-US'],
    ['en-GB', 'en-US'],
    ['es-ES', 'es-ES'],
    ['es-MX', 'es-ES'],
    ['zh-CN', 'zh-CN'],
    ['zh-Hans-SG', 'zh-CN'],
    ['zh', 'zh-CN'],
    ['fr-FR', 'en-US'],
    ['de-DE', 'en-US'],
    ['ptx', 'en-US'],
    ['', 'en-US'],
    [undefined, 'en-US'],
  ])('resolves browser language %s to %s', async (browserLanguage, expected) => {
    translate.getBrowserCultureLang.mockReturnValue(browserLanguage);
    const service = TestBed.inject(I18nService);

    await firstValueFrom(service.initialize());
    expect(service.currentLanguage()).toBe(expected);
    expect(translate.use).toHaveBeenCalledWith(expected);
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it('uses the browser base language when its culture is unavailable', async () => {
    translate.getBrowserLang.mockReturnValue('pt');
    const service = TestBed.inject(I18nService);

    await firstValueFrom(service.initialize());
    expect(service.currentLanguage()).toBe('pt-BR');
  });

  it('stores a manual selection and gives it priority over browser detection', async () => {
    translate.getBrowserCultureLang.mockReturnValue('pt-BR');
    const service = TestBed.inject(I18nService);

    await firstValueFrom(service.setLanguage('es-ES'));
    await firstValueFrom(service.initialize());
    expect(service.currentLanguage()).toBe('es-ES');
    expect(localStorage.getItem(storageKey)).toBe('es-ES');
  });

  it('rechecks the browser language on a later initialization after automatic detection', async () => {
    const service = TestBed.inject(I18nService);

    translate.getBrowserCultureLang.mockReturnValue('pt-BR');
    await firstValueFrom(service.initialize());
    translate.getBrowserCultureLang.mockReturnValue('en-GB');
    await firstValueFrom(service.initialize());
    expect(service.currentLanguage()).toBe('en-US');
  });

  it('uses English as the translation fallback', () => {
    expect(DEFAULT_LANGUAGE).toBe('en-US');
  });
});
