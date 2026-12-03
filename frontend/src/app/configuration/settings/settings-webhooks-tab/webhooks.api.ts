import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../../../core/http/api-client';
import { Webhook, WebhookEvent, WebhookPreview, WebhookTestResult } from './webhook.models';

export interface WebhookSimulation {
  webhook: Webhook;
  event?: WebhookEvent;
}

@Injectable({ providedIn: 'root' })
export class WebhooksApi {
  private readonly http = inject(ApiClient);

  list(): Promise<Webhook[]> {
    return this.http.get('/webhooks');
  }

  save(webhooks: Webhook[]): Promise<Webhook[]> {
    return this.http.put('/webhooks', webhooks);
  }

  preview(body: WebhookSimulation): Promise<WebhookPreview> {
    return this.http.post('/webhooks/preview', body);
  }

  test(body: WebhookSimulation): Promise<WebhookTestResult> {
    return this.http.post('/webhooks/test', body);
  }
}
