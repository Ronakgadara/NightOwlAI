import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { RunLogger } from './logger.js';
import { runNightOwlWorkflow, type OrchestratorConfig } from './orchestrator.js';

export interface LoopCheckpoint {
  loopId: string;
  startedAt: string;
  deadlineAt: string;
  currentCycle: number;
  completedCycles: string[];
  status: 'running' | 'completed';
}

export interface NightShiftLoopConfig {
  loopId: string;
  repoDir: string;
  runsDir: string;
  tirionBin: string;
  durationHours: number;
  intervalMinutes: number;
  maxCycles?: number;
  dryRun?: boolean;
  useWorktree?: boolean;
  sonarToken?: string;
  sonarProjectKey?: string;
  executor?: OrchestratorConfig['executor'];
  tirionRunner?: OrchestratorConfig['tirionRunner'];
  sleepFn?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs NightOwl AI in a durable, crash-recoverable continuous loop (default 6h for Night Shift).
 */
export async function runNightShiftLoop(config: NightShiftLoopConfig): Promise<LoopCheckpoint> {
  const sleep = config.sleepFn ?? defaultSleep;
  const logger = new RunLogger(config.runsDir, config.loopId);
  const checkpointPath = path.join(config.runsDir, config.loopId, 'loop-checkpoint.json');

  let loopCp = await loadOrCreateLoopCheckpoint(checkpointPath, config);
  await logger.log('info', 'loop.start', {
    loopId: loopCp.loopId,
    deadlineAt: loopCp.deadlineAt,
    currentCycle: loopCp.currentCycle,
    completedCycles: loopCp.completedCycles.length,
  });

  while (true) {
    if (config.maxCycles !== undefined && loopCp.completedCycles.length >= config.maxCycles) {
      break;
    }
    if (Date.now() >= Date.parse(loopCp.deadlineAt)) {
      break;
    }

    const cycleRunId = `${config.loopId}-cycle-${String(loopCp.currentCycle).padStart(3, '0')}`;
    await logger.log('info', 'loop.cycle.start', { cycleRunId, cycle: loopCp.currentCycle });

    await runNightOwlWorkflow({
      runId: cycleRunId,
      repoDir: config.repoDir,
      runsDir: config.runsDir,
      tirionBin: config.tirionBin,
      dryRun: config.dryRun,
      useWorktree: config.useWorktree,
      sonarToken: config.sonarToken,
      sonarProjectKey: config.sonarProjectKey,
      executor: config.executor,
      tirionRunner: config.tirionRunner,
    });

    if (!loopCp.completedCycles.includes(cycleRunId)) {
      loopCp.completedCycles.push(cycleRunId);
    }
    loopCp.currentCycle += 1;
    await saveLoopCheckpoint(checkpointPath, loopCp);
    await logger.log('info', 'loop.cycle.completed', { cycleRunId });

    const reachedMax =
      config.maxCycles !== undefined && loopCp.completedCycles.length >= config.maxCycles;
    const remainingMs = Date.parse(loopCp.deadlineAt) - Date.now();
    if (reachedMax || remainingMs <= 0) {
      break;
    }

    const waitMs = Math.min(config.intervalMinutes * 60_000, remainingMs);
    await logger.log('info', 'loop.sleep', { waitMs });
    await sleep(waitMs);
  }

  loopCp.status = 'completed';
  await saveLoopCheckpoint(checkpointPath, loopCp);
  await logger.log('info', 'loop.completed', {
    completedCycles: loopCp.completedCycles.length,
  });
  return loopCp;
}

async function loadOrCreateLoopCheckpoint(
  filePath: string,
  config: NightShiftLoopConfig
): Promise<LoopCheckpoint> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as LoopCheckpoint;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
    const now = Date.now();
    const initial: LoopCheckpoint = {
      loopId: config.loopId,
      startedAt: new Date(now).toISOString(),
      deadlineAt: new Date(now + config.durationHours * 3_600_000).toISOString(),
      currentCycle: 1,
      completedCycles: [],
      status: 'running',
    };
    await saveLoopCheckpoint(filePath, initial);
    return initial;
  }
}

async function saveLoopCheckpoint(filePath: string, checkpoint: LoopCheckpoint): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(tmpPath, JSON.stringify(checkpoint, null, 2), 'utf8');
  await rename(tmpPath, filePath);
}
