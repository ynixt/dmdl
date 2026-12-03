export const logLevels = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'UNKNOWN'] as const;
export type LogLevel = (typeof logLevels)[number];
export type LogSource = 'backend' | 'nginx' | 'aria2';

export interface LogRecord {
  id: string;
  timestamp: string;
  source: LogSource;
  severity: LogLevel;
  message: string;
  truncated: boolean;
}

export interface LogFilters {
  source: LogSource | 'all';
  text: string;
  levels: LogLevel[];
}

export interface LogPage {
  records: LogRecord[];
  cursor: string;
  olderCursor: string | null;
  hasMore: boolean;
  gap: 'reset' | 'retention' | null;
  sources: { source: LogSource; state: string; oldestTimestamp: string | null }[];
}
