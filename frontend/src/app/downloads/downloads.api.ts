import { inject, Injectable } from '@angular/core';
import { ApiClient } from '../core/http/api-client';
import { Content, Release } from '../media/media.models';
import { Aria2Status, DownloadEvent, DownloadStatus, SpeedSample } from './download.models';

@Injectable({ providedIn: 'root' })
export class DownloadsApi {
  private readonly http = inject(ApiClient);

  list(): Promise<DownloadStatus[]> {
    return this.http.get('/downloads');
  }

  events(): EventSource {
    return new EventSource(this.http.base + '/downloads/events', { withCredentials: true });
  }

  enqueue(body: { content: Content; release: Release; destinationId: string }): Promise<unknown> {
    return this.http.post('/downloads', body);
  }

  remove(id?: string): Promise<unknown> {
    return this.http.delete(id ? `/downloads/${id}` : '/downloads/completed');
  }

  control(id: string, body: { generation: number; action: string }): Promise<unknown> {
    return this.http.post(`/downloads/${id}/control`, body);
  }

  speedHistory(id: string): Promise<SpeedSample[]> {
    return this.http.get(`/downloads/${id}/speed-history`);
  }

  history(id: string): Promise<DownloadEvent[]> {
    return this.http.get(`/downloads/${id}/history`);
  }

  dispatchWebhooks(id: string, webhookIds: string[]): Promise<unknown> {
    return this.http.post(`/downloads/${id}/webhooks/dispatch`, { webhookIds });
  }

  resendDelivery(id: string, deliveryId: string): Promise<unknown> {
    return this.http.post(`/downloads/${id}/deliveries/${deliveryId}/resend`);
  }

  aria2Status(): Promise<Aria2Status> {
    return this.http.get('/aria2/status');
  }

  restartAria2(): Promise<Aria2Status> {
    return this.http.post('/aria2/restart');
  }
}
