import { SetupSearch } from '../addons/addon.models';
import { ArrSettings } from '../fields/arr-settings-fields/arr.models';
import { Organization, Transfer } from '../settings/settings.models';

export interface OnboardingDraft {
  arr?: ArrSettings;
  settings: {
    locale: string;
    streamBadgeJson?: string;
    maxConcurrentDownloads: number;
    organization: Organization;
    transfer: Transfer;
  };
  metadataUrl: string;
  metadataName: string;
  search: SetupSearch[];
}

export interface SetupValidation {
  valid: boolean;
  errors: Record<string, string>;
}

export interface Setup {
  missing: string[];
  ready: boolean;
  completed: boolean;
}
