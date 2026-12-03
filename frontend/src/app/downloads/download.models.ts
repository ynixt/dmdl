import { WebhookEvent } from '../configuration/settings/settings-webhooks-tab/webhook.models';
import { Content } from '../media/media.models';

export type Provider = 'TORBOX' | 'ALL_DEBRID' | 'REAL_DEBRID';

export type FinalizationStep =
  | 'HASHING_DOWNLOAD'
  | 'COPYING'
  | 'VERIFYING_COPY'
  | 'VERIFYING_PLACED_FILE'
  | 'FLUSHING'
  | 'PLACING';

export interface FinalizationProgress {
  step: FinalizationStep;
  processedBytes?: number | null;
  totalBytes?: number | null;
  bytesPerSecond?: number | null;
}

export interface Download {
  id: string;
  content: Content;
  provider?: Provider | null;
  state: string;
  organization: {
    storageRoot: string;
    destinationId: string;
    destinationName: string;
  };
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  error?: string;
  progress: {
    completedBytes: number;
    totalBytes?: number;
    speedBytesPerSecond: number;
    connections?: number | null;
    allocation?: {
      allocatedBytes: number;
      totalBytes: number;
      secondsRemaining?: number | null;
    } | null;
    /** aria2's own reported speed; speedBytesPerSecond is the observed 10 s speed. */
    aria2SpeedBytesPerSecond?: number | null;
    /** Observed speed over the last 60 s, used for the remaining time. */
    averageBytesPerSecond?: number | null;
    aria2AnsweredAt?: string | null;
    phase?: TransferPhase | null;
    diskActivity?: DiskActivityAvailability | null;
    /** Container-wide bytes per second written to the staging disk. */
    diskBytesPerSecond?: number | null;
    /** Container-wide page-cache bytes waiting to be written to disk. */
    pendingWriteBytes?: number | null;
    /** Step and progress while the download is finalizing. */
    finalization?: FinalizationProgress | null;
  };
  execution: {
    generation: number;
    availableFiles: { id: string; name: string; size: number }[];
    finalPath?: string;
    originalFileName?: string;
    cancellationCleanupCompleted?: boolean;
    fileAllocationOverride?: string;
  };
}

export type DeliveryState = 'PENDING' | 'SENT' | 'FAILED';

export interface WebhookDelivery {
  id: string;
  requestId: string;
  webhookId?: string | null;
  webhookName: string;
  trigger: 'AUTOMATIC' | 'MANUAL';
  /** Event key; null for a manual dispatch. */
  event?: WebhookEvent | null;
  state: DeliveryState;
  inProgress: boolean;
  attempts: number;
  createdAt: string;
  attemptedAt?: string | null;
  httpStatus?: number | null;
  error?: string | null;
}

export interface DownloadStatus {
  request: Download;
  deliveries?: WebhookDelivery[];
}

export interface DownloadEvent {
  id: string;
  state: string;
  occurredAt: string;
  message?: string;
}

export interface SpeedSample {
  at: string;
  speedBytesPerSecond: number;
  connections: number;
  /** Cumulative completed bytes; absent in samples recorded before it existed. */
  completedBytes?: number | null;
  /** Cumulative container bytes written to the staging disk. */
  diskBytes?: number | null;
}

export type TransferPhase =
  'TRANSFERRING' | 'WAITING_FOR_ARIA2' | 'WRITING_TO_DISK' | 'ARIA2_RESTARTING';

export type DiskActivityAvailability = 'AVAILABLE' | 'CGROUP_V2_MISSING' | 'NO_BLOCK_STATS';

export type Aria2RestartState = 'IDLE' | 'RESTARTING' | 'FAILED';

export interface Aria2Status {
  restartState: Aria2RestartState;
  restartStartedAt?: string | null;
  runningAutoSaveIntervalSeconds?: number | null;
  savedAutoSaveIntervalSeconds: number;
  restartPending: boolean;
}
