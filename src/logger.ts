import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  runId: string;
  event: string;
  details?: Record<string, unknown>;
}

/**
 * Writes timestamped JSONL logs to runs/<runId>/run.jsonl and echoes to stdout.
 */
export class RunLogger {
  private readonly logPath: string;

  constructor(
    runsDir: string,
    private readonly runId: string
  ) {
    this.logPath = path.join(runsDir, runId, 'run.jsonl');
  }

  async log(
    level: LogLevel,
    event: string,
    details?: Record<string, unknown>
  ): Promise<void> {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      runId: this.runId,
      event,
      ...(details ? { details } : {}),
    };
    await mkdir(path.dirname(this.logPath), { recursive: true });
    await appendFile(this.logPath, `${JSON.stringify(entry)}\n`, 'utf8');
    console.log(JSON.stringify(entry));
  }
}
