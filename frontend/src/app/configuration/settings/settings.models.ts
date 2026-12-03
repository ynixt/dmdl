import { Category } from '../../media/media.models';

export interface Organization {
  revision: number;
  categories: Record<Category, CategoryOrganization>;
}

export interface StorageDestination {
  id: string;
  name: string;
  path: string;
}

export interface CategoryOrganization {
  folderTemplate: string;
  destinations: StorageDestination[];
  defaultDestinationId: string | null;
}

export interface StorageDirectories {
  currentPath: string | null;
  parentPath: string | null;
  roots: string[];
  directories: { name: string; path: string }[];
}

export interface Transfer {
  split: number;
  maxConnectionPerServer: number;
  minSplitSizeMib: number;
  maxTries: number;
  retryWaitSeconds: number;
  fileAllocation: string;
  ipv6Enabled: boolean;
  lowestSpeedLimitEnabled?: boolean;
  lowestSpeedLimitKib?: number;
  diskCacheMib?: number;
  timeoutSeconds?: number;
  maxFileNotFound?: number;
  maxConcurrentPerDebrid?: number;
  autoSaveIntervalSeconds?: number;
}

export interface FinalizationChecks {
  hashDownloadedFile: boolean;
  verifyCopy: boolean;
  verifyPlacedFile: boolean;
}

export interface Settings {
  username: string;
  locale: string;
  streamBadgeJson?: string;
  maxConcurrentDownloads: number;
  organization: Organization;
  transfer: Transfer;
  finalization?: FinalizationChecks;
  storageRoot: string;
  onboardingCompleted: boolean;
  configurationRevision: number;
}
