export type WebhookEvent =
  | 'download.requested'
  | 'download.transferring'
  | 'download.needs_action'
  | 'download.paused'
  | 'download.failed'
  | 'download.cancelled'
  | 'download.completed';

export interface WebhookHeader {
  name: string;
  value: string;
}

export interface Webhook {
  id?: string;
  name: string;
  method: string;
  url: string;
  headers: WebhookHeader[];
  bodyMode: 'NONE' | 'TEMPLATE';
  body?: string | null;
  events: WebhookEvent[];
  manual: boolean;
  enabled: boolean;
}

export interface WebhookPreview {
  method: string;
  url: string;
  headers: WebhookHeader[];
  body?: string | null;
}

export interface WebhookTestResult {
  ok: boolean;
  status?: number | null;
  error?: string | null;
}
