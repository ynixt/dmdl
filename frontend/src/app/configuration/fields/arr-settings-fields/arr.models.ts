export interface ArrSettings {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  titleTemplate?: string;
}

export interface ArrTitlePreview {
  cached: string;
  uncached: string;
}

export const DEFAULT_ARR_TITLE_TEMPLATE = `{{#cached}}
#{{releasePosition}} ⚡{{upstreamAddon}}{{#debrid}} ({{debrid}}){{/debrid}} - {{release}}
{{/cached}}
{{^cached}}
#{{releasePosition}} {{upstreamAddon}}{{#debrid}} ({{debrid}}){{/debrid}}{{#hasSeeds}} 👤 {{seeds}}{{/hasSeeds}} - {{release}}
{{/cached}}`;

export const DEFAULT_ARR_SETTINGS: ArrSettings = { enabled: false, baseUrl: '', apiKey: '' };
