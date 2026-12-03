import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { CheckboxModule } from '@openng/optimus-ui/checkbox';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { SelectModule } from '@openng/optimus-ui/select';
import { ToggleSwitchModule } from '@openng/optimus-ui/toggleswitch';
import { Webhook, WebhookEvent, WebhookPreview } from './webhook.models';
import { WebhooksApi, WebhookSimulation } from './webhooks.api';
import { CodeEditorComponent, CodeEditorLanguage } from '../../../shared/code-editor/code-editor';
import { SecretInputComponent } from '../../../shared/secret-input/secret-input';
import { SettingsDraftStore } from '../settings-draft.store';
import { SettingsFeedbackComponent } from '../settings-feedback/settings-feedback';
import {
  WEBHOOK_EVENTS,
  WEBHOOK_METHODS,
  WEBHOOK_VARIABLES,
  webhookEventLabel,
  webhookPreset,
  WebhookPresetId,
} from '../webhook-presets';

/** Simulated trigger for previews and tests; '' is a manual dispatch. */
type Simulation = WebhookEvent | '';

@Component({
  selector: 'app-settings-webhooks-tab',
  imports: [
    FormsModule,
    TranslatePipe,
    ButtonModule,
    CheckboxModule,
    InputTextModule,
    SelectModule,
    ToggleSwitchModule,
    SecretInputComponent,
    CodeEditorComponent,
    SettingsFeedbackComponent,
  ],
  styleUrls: ['../../../shared/styles/debrid.scss', '../../wizard.scss'],
  templateUrl: './settings-webhooks-tab.html',
})
export class SettingsWebhooksTabComponent {
  readonly store = inject(SettingsDraftStore);
  readonly slice = this.store.webhooks;
  private readonly webhooksApi = inject(WebhooksApi);
  readonly events = WEBHOOK_EVENTS;
  readonly methods = [...WEBHOOK_METHODS];
  readonly variables = WEBHOOK_VARIABLES;
  readonly presets: { id: WebhookPresetId; label: string }[] = [
    { id: 'blank', label: 'KZ.WEBHOOK_PRESET_BLANK' },
    { id: 'jellyfin', label: 'KZ.WEBHOOK_PRESET_JELLYFIN' },
    { id: 'homeAssistant', label: 'KZ.WEBHOOK_PRESET_HOME_ASSISTANT' },
    { id: 'ntfy', label: 'KZ.WEBHOOK_PRESET_NTFY' },
  ];
  readonly bodyModes = [
    { id: 'NONE', label: 'KZ.WEBHOOK_BODY_NONE' },
    { id: 'TEMPLATE', label: 'KZ.WEBHOOK_BODY_TEMPLATE' },
  ];
  readonly simulations: { id: Simulation; label: string }[] = [
    { id: '', label: 'KZ.WEBHOOK_MANUAL' },
    ...WEBHOOK_EVENTS.map((event) => ({ id: event, label: webhookEventLabel(event) })),
  ];
  readonly preset = signal<WebhookPresetId>('blank');
  readonly pending = signal<string | null>(null);
  readonly results = signal<
    Record<
      string,
      { ok: boolean; message?: string; status?: number | null; preview?: WebhookPreview }
    >
  >({});
  private readonly simulated = signal<Record<string, Simulation>>({});

  readonly eventLabel = webhookEventLabel;

  token(variable: string): string {
    return `{{${variable}}}`;
  }

  previewText(rendered: WebhookPreview): string {
    return [
      `${rendered.method} ${rendered.url}`,
      ...rendered.headers.map((header) => `${header.name}: ${header.value}`),
      '',
      rendered.body ?? '',
    ].join('\n');
  }

  items(): Webhook[] {
    return this.slice.draft().items;
  }

  field(index: number, name: string): string {
    return `webhook-${index}-${name.replace(/\./g, '-')}`;
  }

  error(index: number, name: string): string | undefined {
    return this.slice.errors()[`webhooks.${index}.${name}`];
  }

  /** Webhooks added since the tab loaded; their URL and header values start visible. */
  private readonly created = new Set<string>();

  /** Same rule as the backend, which JSON-escapes values only for a JSON Content-Type. */
  private jsonContentType(webhook: Webhook): boolean {
    const contentType = webhook.headers
      .filter((header) => header.name.trim().toLowerCase() === 'content-type')
      .at(-1);
    return /application\/json|\+json/i.test(contentType?.value ?? '');
  }

  /** Starts with an object or array, not with a Mustache tag. */
  private bodyLooksLikeJson(webhook: Webhook): boolean {
    return /^\s*(\[|\{(?!\{))/.test(webhook.body ?? '');
  }

  /** Highlighting is only visual, so a JSON-looking body is highlighted as JSON even without the header. */
  bodyLanguage(webhook: Webhook): CodeEditorLanguage {
    return this.jsonContentType(webhook) || this.bodyLooksLikeJson(webhook) ? 'json' : 'text';
  }

  jsonWithoutContentType(webhook: Webhook): boolean {
    return this.bodyLooksLikeJson(webhook) && !this.jsonContentType(webhook);
  }

  bodyDescription(index: number, webhook: Webhook): string {
    const ids = [this.field(index, 'variables')];
    if (this.jsonWithoutContentType(webhook)) {
      ids.push(this.field(index, 'body-json'));
    }
    return ids.join(' ');
  }

  isNew(webhook: Webhook): boolean {
    return webhook.id !== undefined && this.created.has(webhook.id);
  }

  add(): void {
    const webhook = webhookPreset(this.preset());
    if (webhook.id) {
      this.created.add(webhook.id);
    }
    this.slice.patch({ items: [...this.items(), webhook] });
  }

  remove(index: number): void {
    this.slice.patch({ items: this.items().filter((_, position) => position !== index) });
  }

  update(index: number, value: Partial<Webhook>): void {
    this.slice.patch({
      items: this.items().map((webhook, position) =>
        position === index ? { ...webhook, ...value } : webhook,
      ),
    });
  }

  toggleEvent(index: number, event: WebhookEvent, checked: boolean): void {
    const current = this.items()[index].events.filter((item) => item !== event);
    // Keep the canonical event order regardless of click order.
    const events = WEBHOOK_EVENTS.filter((item) =>
      item === event ? checked : current.includes(item),
    );
    this.update(index, { events });
  }

  addHeader(index: number): void {
    this.update(index, { headers: [...this.items()[index].headers, { name: '', value: '' }] });
  }

  removeHeader(index: number, headerIndex: number): void {
    this.update(index, {
      headers: this.items()[index].headers.filter((_, position) => position !== headerIndex),
    });
  }

  updateHeader(
    index: number,
    headerIndex: number,
    value: Partial<{ name: string; value: string }>,
  ): void {
    this.update(index, {
      headers: this.items()[index].headers.map((header, position) =>
        position === headerIndex ? { ...header, ...value } : header,
      ),
    });
  }

  simulation(webhook: Webhook): Simulation {
    return this.simulated()[webhook.id!] ?? webhook.events[0] ?? '';
  }

  simulate(webhook: Webhook, value: Simulation): void {
    this.simulated.update((current) => ({ ...current, [webhook.id!]: value }));
  }

  /** Server-rendered, so the preview always matches what is sent. */
  preview(webhook: Webhook): Promise<void> {
    return this.call(webhook, 'preview', async (body) => {
      const rendered = await this.webhooksApi.preview(body);
      return { ok: true, preview: rendered };
    });
  }

  /** Sends one real request with the values being edited, saved or not. */
  test(webhook: Webhook): Promise<void> {
    return this.call(webhook, 'test', async (body) => {
      const result = await this.webhooksApi.test(body);
      return {
        ok: result.ok,
        status: result.status,
        message: result.ok ? 'KZ.CONNECTION_OK' : (result.error ?? 'KZ.REQUEST_FAILED'),
      };
    });
  }

  private async call(
    webhook: Webhook,
    kind: 'preview' | 'test',
    action: (body: WebhookSimulation) => Promise<{
      ok: boolean;
      message?: string;
      status?: number | null;
      preview?: WebhookPreview;
    }>,
  ): Promise<void> {
    if (this.pending()) return;
    const id = webhook.id!;
    this.pending.set(`${id}:${kind}`);
    const event = this.simulation(webhook);
    try {
      const result = await action({
        webhook: structuredClone(webhook),
        ...(event ? { event } : {}),
      });
      this.results.update((current) => ({ ...current, [id]: result }));
    } catch (error) {
      const response = (error as { error?: { error?: string; errors?: Record<string, string> } })
        ?.error;
      const fieldError = Object.values(response?.errors ?? {})[0];
      this.results.update((current) => ({
        ...current,
        [id]: { ok: false, message: fieldError ?? response?.error ?? 'KZ.REQUEST_FAILED' },
      }));
    } finally {
      this.pending.set(null);
    }
  }
}
