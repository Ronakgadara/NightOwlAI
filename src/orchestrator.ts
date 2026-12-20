import path from 'node:path';
import { CheckpointStore, type RunCheckpoint } from './checkpoint.js';
import { RunLogger } from './logger.js';
import { createNightOwlOmegaRuntime, type NightOwlOmegaRuntime } from './omega-runtime.js';
import { runPlanner, type MaintenanceTask } from './planner.js';
import { generateMorningReport } from './reporter.js';
import type { CommandExecutor } from './runner.js';
import { execCommand } from './runner.js';
import { runScout, type ScoutReport } from './scout.js';
import { TirionRunner, type TirionTaskResult } from './tirion.js';
import { runVerifier, type VerificationReport } from './verifier.js';
import { ensureTaskWorktree } from './worktree.js';

export interface OrchestratorConfig {
  runId: string;
  repoDir: string;
  runsDir: string;
  tirionBin: string;
  dryRun?: boolean;
  useWorktree?: boolean;
  sonarToken?: string;
  sonarProjectKey?: string;
  executor?: CommandExecutor;
  tirionRunner?: TirionRunner;
  omegaRuntime?: NightOwlOmegaRuntime;
}

/**
 * Executes the 5-step NightOwl AI pipeline with durable crash-recovery checkpoints.
 */
export async function runNightOwlWorkflow(config: OrchestratorConfig): Promise<RunCheckpoint> {
  const executor = config.executor ?? execCommand;
  const store = new CheckpointStore(config.runsDir, config.runId);
  const logger = new RunLogger(config.runsDir, config.runId);
  const omega =
    config.omegaRuntime ??
    createNightOwlOmegaRuntime(
      config.repoDir,
      path.join(config.runsDir, 'nightowl-memory.json')
    );
  const tirion =
    config.tirionRunner ??
    new TirionRunner(
      {
        binPath: config.tirionBin,
        repoDir: config.repoDir,
        runsDir: config.runsDir,
        dryRun: config.dryRun,
      },
      executor
    );

  let checkpoint = await store.loadOrCreate(config.runId);
  await logger.log('info', 'workflow.start', {
    completedSteps: checkpoint.completedSteps,
    nextStep: store.getNextStep(checkpoint),
  });

  while (true) {
    const step = store.getNextStep(checkpoint);
    if (step === null) {
      await omega.recordRunEvent(config.runId, `Workflow completed with status=${checkpoint.status}`, ['completed']);
      await logger.log('info', 'workflow.completed', { status: checkpoint.status });
      return checkpoint;
    }

    await logger.log('info', 'step.start', { step });

    if (step === 'scout') {
      const scout = await runScout(config.repoDir, executor, {
        sonarToken: config.sonarToken,
        sonarProjectKey: config.sonarProjectKey,
      });
      await omega.recordRunEvent(config.runId, `Scout found ${scout.findings.length} finding(s)`, ['scout']);
      checkpoint = await store.markStepComplete(checkpoint, 'scout', scout);
    } else if (step === 'plan') {
      const scout = checkpoint.outputs.scout as ScoutReport;
      const tasks = runPlanner(config.runId, scout);
      checkpoint = await store.markStepComplete(checkpoint, 'plan', tasks);
    } else if (step === 'develop') {
      const tasks = (checkpoint.outputs.plan as MaintenanceTask[]) ?? [];
      const useWorktree = config.useWorktree ?? !config.dryRun;
      const results: TirionTaskResult[] = [];
      for (const task of tasks) {
        let workingDir = config.repoDir;
        if (useWorktree) {
          const wt = await ensureTaskWorktree(
            config.repoDir,
            task.id,
            task.branchName,
            executor
          );
          workingDir = wt.worktreePath;
        }
        const res = await tirion.runTask(
          config.runId,
          task.id,
          task.branchName,
          task.prompt,
          workingDir
        );
        results.push(res);
      }
      checkpoint = await store.markStepComplete(checkpoint, 'develop', results);
    } else if (step === 'verify') {
      const verification = await runVerifier({
        repoDir: config.repoDir,
        sonarToken: config.sonarToken,
        sonarProjectKey: config.sonarProjectKey,
        executor,
      });
      checkpoint = await store.markStepComplete(checkpoint, 'verify', verification);
    } else if (step === 'report') {
      const reportPath = await generateMorningReport({
        runId: config.runId,
        runsDir: config.runsDir,
        scout: checkpoint.outputs.scout as ScoutReport,
        tasks: (checkpoint.outputs.plan as MaintenanceTask[]) ?? [],
        developResults: (checkpoint.outputs.develop as TirionTaskResult[]) ?? [],
        verification: checkpoint.outputs.verify as VerificationReport,
      });
      checkpoint = await store.markStepComplete(checkpoint, 'report', { reportPath });
    }

    await logger.log('info', 'step.completed', { step });
  }
}
