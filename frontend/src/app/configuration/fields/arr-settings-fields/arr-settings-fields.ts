import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { catchError, map, of, switchMap, timer } from 'rxjs';
import { ArrSettings, ArrTitlePreview, DEFAULT_ARR_TITLE_TEMPLATE } from './arr.models';
import { SettingsApi } from '../../settings/settings.api';
import { CodeEditorComponent } from '../../../shared/code-editor/code-editor';
import { SecretInputComponent } from '../../../shared/secret-input/secret-input';

// A 64-character alphabet maps evenly from random bytes and is safe in URLs.
const KEY_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
interface TitlePreviewResult {
  template: string;
  examples?: ArrTitlePreview;
  error?: string;
}

@Component({
  selector: 'app-arr-settings-fields',
  imports: [
    FormsModule,
    TranslatePipe,
    ButtonModule,
    InputTextModule,
    SecretInputComponent,
    CodeEditorComponent,
  ],
  styleUrls: [
    '../../../shared/styles/debrid.scss',
    '../../wizard.scss',
    './arr-settings-fields.scss',
  ],
  templateUrl: './arr-settings-fields.html',
})
export class ArrSettingsFieldsComponent {
  readonly prefix = input.required<string>();
  readonly value = input.required<ArrSettings>();
  readonly valueChange = output<ArrSettings>();
  readonly errors = input<Record<string, string>>({});
  readonly disabled = input(false);
  private readonly settingsApi = inject(SettingsApi);
  readonly defaultTitleTemplate = DEFAULT_ARR_TITLE_TEMPLATE;
  readonly titleKinds = ['cached', 'uncached'] as const;
  readonly variables = [
    'release',
    'releasePosition',
    'upstreamAddon',
    'addon',
    'debrid',
    'source',
    'cached',
    'seeds',
    'hasSeeds',
  ] as const;
  readonly titleTemplate = computed(() => this.value().titleTemplate ?? this.defaultTitleTemplate);
  private readonly draftTemplate = computed(() =>
    this.value().enabled ? this.titleTemplate() : null,
  );
  private readonly preview = toSignal(
    toObservable(this.draftTemplate).pipe(
      switchMap((template) =>
        template === null
          ? of(null)
          : timer(180).pipe(
              switchMap(() =>
                this.settingsApi.previewArrTitle({
                  titleTemplate: template,
                }),
              ),
              map((examples): TitlePreviewResult => ({ template, examples })),
              catchError((error: unknown) =>
                of<TitlePreviewResult>({
                  template,
                  error:
                    error instanceof HttpErrorResponse
                      ? error.error?.errors?.['arr.titleTemplate']
                      : undefined,
                }),
              ),
            ),
      ),
    ),
  );
  readonly currentPreview = computed(() => {
    const preview = this.preview();
    return preview?.template === this.draftTemplate() ? preview : null;
  });
  readonly previewUnavailable = computed(() => {
    const preview = this.currentPreview();
    return !!preview && !preview.examples && !preview.error;
  });
  readonly titleError = computed(() => {
    const preview = this.currentPreview();
    return preview?.error ?? (preview?.examples ? undefined : this.errors()['arr.titleTemplate']);
  });

  patch(change: Partial<ArrSettings>): void {
    this.valueChange.emit({ ...this.value(), ...change });
  }

  generateKey(): void {
    const bytes = new Uint8Array(64);
    let apiKey: string;
    do {
      crypto.getRandomValues(bytes);
      apiKey = Array.from(bytes, (byte) => KEY_ALPHABET[byte % KEY_ALPHABET.length]).join('');
    } while (
      !/[a-z]/.test(apiKey) ||
      !/[A-Z]/.test(apiKey) ||
      !/\d/.test(apiKey) ||
      !/[-_]/.test(apiKey)
    );
    this.patch({ apiKey });
  }
}
