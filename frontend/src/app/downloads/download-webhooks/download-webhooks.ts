import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from '@openng/optimus-ui/button';
import { CheckboxModule } from '@openng/optimus-ui/checkbox';
import { DialogModule } from '@openng/optimus-ui/dialog';
import { Webhook } from '../../configuration/settings/settings-webhooks-tab/webhook.models';
import { WebhookDelivery } from '../download.models';
import { DownloadsApi } from '../downloads.api';
import { webhookEventLabel } from '../../configuration/settings/webhook-presets';

/** Delivery history of one download plus manual dispatch of webhooks. */
@Component({
  selector: 'app-download-webhooks',
  imports: [DatePipe, FormsModule, TranslatePipe, ButtonModule, CheckboxModule, DialogModule],
  styleUrl: '../../shared/styles/debrid.scss',
  templateUrl: './download-webhooks.html',
})
export class DownloadWebhooksComponent {
  private readonly downloadsApi = inject(DownloadsApi);
  readonly requestId = input.required<string>();
  readonly deliveries = input<WebhookDelivery[]>([]);
  readonly webhooks = input<Webhook[]>([]);
  readonly changed = output<void>();
  readonly manualWebhooks = computed(() =>
    this.webhooks().filter((webhook) => webhook.manual && webhook.enabled && webhook.id),
  );
  readonly visible = signal(false);
  readonly selected = signal<Set<string>>(new Set());
  readonly busy = signal(false);
  readonly resending = signal<string | null>(null);
  readonly error = signal('');
  readonly eventLabel = webhookEventLabel;

  canResend(delivery: WebhookDelivery): boolean {
    return (
      delivery.trigger === 'AUTOMATIC' &&
      delivery.state === 'FAILED' &&
      !delivery.inProgress &&
      !!delivery.webhookId
    );
  }

  open(): void {
    this.selected.set(new Set());
    this.error.set('');
    this.visible.set(true);
  }

  toggle(id: string, checked: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async dispatch(): Promise<void> {
    const webhookIds = [...this.selected()];
    if (!webhookIds.length) return;
    const sent = await this.run(() =>
      this.downloadsApi.dispatchWebhooks(this.requestId(), webhookIds),
    );
    if (sent) this.visible.set(false);
  }

  async resend(delivery: WebhookDelivery): Promise<void> {
    this.resending.set(delivery.id);
    await this.run(() => this.downloadsApi.resendDelivery(this.requestId(), delivery.id));
    this.resending.set(null);
  }

  /** One request at a time per download; a double click cannot queue a second attempt. */
  private async run(action: () => Promise<unknown>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
      this.changed.emit();
      return true;
    } catch (error) {
      this.error.set(
        (error as { error?: { error?: string } })?.error?.error ?? 'KZ.REQUEST_FAILED',
      );
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
