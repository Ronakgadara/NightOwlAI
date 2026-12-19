import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const WORKFLOW_STEPS = ['scout', 'plan', 'develop', 'verify', 'report'] as const;
export type WorkflowStep = (typeof WORKFLOW_STEPS)[number];

export interface RunCheckpoint {
  runId: string;
  startedAt: string;
  updatedAt: string;
  status: 'running' | 'completed' | 'failed';
  completedSteps: WorkflowStep[];
  outputs: Partial<Record<WorkflowStep, unknown>>;
}

/**
 * Persists durable, crash-recoverable workflow checkpoints using atomic file renames.
 */
export class CheckpointStore {
  private readonly filePath: string;

  constructor(runsDir: string, runId: string) {
    this.filePath = path.join(runsDir, runId, 'checkpoint.json');
  }

  /** Loads an existing checkpoint for resume, or initializes a new one. */
  async loadOrCreate(runId: string): Promise<RunCheckpoint> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      return JSON.parse(raw) as RunCheckpoint;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
      const now = new Date().toISOString();
      const initial: RunCheckpoint = {
        runId,
        startedAt: now,
        updatedAt: now,
        status: 'running',
        completedSteps: [],
        outputs: {},
      };
      await this.save(initial);
      return initial;
    }
  }

  /** Returns the first step not yet recorded in completedSteps, or null when finished. */
  getNextStep(checkpoint: RunCheckpoint): WorkflowStep | null {
    for (const step of WORKFLOW_STEPS) {
      if (!checkpoint.completedSteps.includes(step)) {
        return step;
      }
    }
    return null;
  }

  /** Records a completed step and atomically persists the updated checkpoint. */
  async markStepComplete(
    checkpoint: RunCheckpoint,
    step: WorkflowStep,
    output: unknown
  ): Promise<RunCheckpoint> {
    if (!checkpoint.completedSteps.includes(step)) {
      checkpoint.completedSteps.push(step);
    }
    checkpoint.outputs[step] = output;
    checkpoint.updatedAt = new Date().toISOString();
    if (this.getNextStep(checkpoint) === null) {
      checkpoint.status = 'completed';
    }
    await this.save(checkpoint);
    return checkpoint;
  }

  private async save(checkpoint: RunCheckpoint): Promise<void> {
    const dir = path.dirname(this.filePath);
    await mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(tmpPath, JSON.stringify(checkpoint, null, 2), 'utf8');
    await rename(tmpPath, this.filePath);
  }
}
