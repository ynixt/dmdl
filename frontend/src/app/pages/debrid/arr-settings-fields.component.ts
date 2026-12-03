import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { catchError, map, of, switchMap, timer } from 'rxjs';
import { CodeEditorComponent } from '../../components/code-editor/code-editor.component';
import { SecretInputComponent } from '../../components/secret-input/secret-input.component';
import {
  ArrSettings,
  ArrTitlePreview,
  DebridApi,
  DEFAULT_ARR_TITLE_TEMPLATE,
} from '../../services/debrid-api.service';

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
  styleUrls: ['./debrid.scss', './wizard.scss', './arr-settings-fields.component.scss'],
  template: `
    <label class="inline-choice">
      <input
        type="checkbox"
        [ngModel]="value().enabled"
        (ngModelChange)="patch({ enabled: $event })"
        [disabled]="disabled()"
      />
      {{ 'KZ.ARR_ENABLE' | translate }}
    </label>
    @if (value().enabled) {
      <div class="field">
        <label [for]="prefix() + '-base-url'">{{ 'KZ.ARR_BASE_URL' | translate }}</label>
        <input
          pInputText
          type="url"
          [id]="prefix() + '-base-url'"
          [ngModel]="value().baseUrl"
          (ngModelChange)="patch({ baseUrl: $event })"
          placeholder="http://dmdl:8080"
          [disabled]="disabled()"
          [attr.aria-invalid]="errors()['arr.baseUrl'] ? 'true' : null"
          [attr.aria-describedby]="
            prefix() +
            '-base-url-help' +
            (errors()['arr.baseUrl'] ? ' ' + prefix() + '-base-url-error' : '')
          "
        />
        <small class="hint" [id]="prefix() + '-base-url-help'">{{
          'KZ.ARR_BASE_URL_HELP' | translate
        }}</small>
        @if (errors()['arr.baseUrl']; as message) {
          <small class="error" role="alert" [id]="prefix() + '-base-url-error'">{{
            message | translate
          }}</small>
        }
      </div>
      <div class="field">
        <label [for]="prefix() + '-api-key'">{{ 'KZ.ARR_API_KEY' | translate }}</label>
        <app-secret-input
          [inputId]="prefix() + '-api-key'"
          [ngModel]="value().apiKey"
          (ngModelChange)="patch({ apiKey: $event ?? '' })"
          [strengthFeedback]="true"
          [disabled]="disabled()"
          [invalid]="!!errors()['arr.apiKey']"
          [describedBy]="
            prefix() +
            '-api-key-help' +
            (errors()['arr.apiKey'] ? ' ' + prefix() + '-api-key-error' : '')
          "
        />
        @if (errors()['arr.apiKey']; as message) {
          <small class="error" role="alert" [id]="prefix() + '-api-key-error'">{{
            message | translate
          }}</small>
        }
        <p-button
          [label]="'KZ.ARR_GENERATE_KEY' | translate"
          icon="pi pi-key"
          severity="secondary"
          [outlined]="true"
          [disabled]="disabled()"
          (onClick)="generateKey()"
        />
      </div>
      <p class="hint muted text-xs arr-client-help" [id]="prefix() + '-api-key-help'">
        {{ 'KZ.ARR_CLIENT_HELP' | translate }}
      </p>

      <section class="arr-title-formats" [attr.aria-labelledby]="prefix() + '-title-formats'">
        <header class="arr-format-heading">
          <h3 [id]="prefix() + '-title-formats'">{{ 'KZ.ARR_TITLE_FORMATS' | translate }}</h3>
          <p class="hint text-sm" [id]="prefix() + '-title-help'">
            {{ 'KZ.ARR_TITLE_FORMAT_HELP' | translate }}
          </p>
        </header>

        <app-code-editor
          [inputId]="prefix() + '-title-template'"
          [labelledBy]="prefix() + '-title-formats'"
          [describedBy]="
            prefix() + '-title-help' + (titleError() ? ' ' + prefix() + '-title-error' : '')
          "
          [ngModel]="titleTemplate()"
          (ngModelChange)="patch({ titleTemplate: $event })"
          [disabled]="disabled()"
          [invalid]="!!titleError()"
        />
        @if (titleError(); as message) {
          <small class="error" role="alert" [id]="prefix() + '-title-error'">{{
            message | translate
          }}</small>
        }

        <details class="arr-format-variables">
          <summary>{{ 'KZ.ARR_TITLE_VARIABLES' | translate }}</summary>
          <dl>
            @for (variable of variables; track variable) {
              <div>
                <dt>
                  <code>{{ '{' + '{' + variable + '}' + '}' }}</code>
                </dt>
                <dd>{{ 'KZ.ARR_TITLE_VARIABLE_' + variable | translate }}</dd>
              </div>
            }
          </dl>
        </details>

        <div class="arr-format-previews" [attr.aria-busy]="!currentPreview()">
          <h4 class="muted text-xs">{{ 'KZ.ARR_TITLE_PREVIEW' | translate }}</h4>
          @for (kind of titleKinds; track kind) {
            <div class="arr-format-preview">
              <span class="muted text-xs">{{ 'KZ.ARR_TITLE_' + kind | translate }}</span>
              <code>{{ currentPreview()?.examples?.[kind] ?? '—' }}</code>
            </div>
          }
          @if (previewUnavailable()) {
            <small class="hint">{{ 'KZ.ARR_TITLE_PREVIEW_UNAVAILABLE' | translate }}</small>
          }
        </div>
        <footer class="arr-format-actions">
          <p-button
            [label]="'KZ.RESTORE_DEFAULTS' | translate"
            severity="secondary"
            [outlined]="true"
            [disabled]="disabled()"
            (onClick)="patch({ titleTemplate: defaultTitleTemplate })"
          />
        </footer>
      </section>
    }
  `,
})
export class ArrSettingsFieldsComponent {
  readonly prefix = input.required<string>();
  readonly value = input.required<ArrSettings>();
  readonly valueChange = output<ArrSettings>();
  readonly errors = input<Record<string, string>>({});
  readonly disabled = input(false);
  private readonly api = inject(DebridApi);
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
                this.api.post<ArrTitlePreview>('/settings/arr/title-preview', {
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
