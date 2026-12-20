import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { CommandExecutor } from './runner.js';
import { execCommand } from './runner.js';

export interface TirionConfig {
  binPath: string;
  repoDir: string;
  runsDir: string;
  timeoutSeconds?: number;
  dryRun?: boolean;
}

export interface TirionTaskResult {
  taskId: string;
  branchName: string;
  exitCode: number;
  resultFile: string;
  dryRun: boolean;
  summary: string;
}

/**
 * Invokes Tirion CLI headlessly to execute an isolated maintenance task.
 */
export class TirionRunner {
  constructor(
    private readonly config: TirionConfig,
    private readonly executor: CommandExecutor = execCommand
  ) {}

  async runTask(
    runId: string,
    taskId: string,
    branchName: string,
    prompt: string,
    workingDir?: string
  ): Promise<TirionTaskResult> {
    const targetDir = workingDir ?? this.config.repoDir;
    const resultDir = path.join(this.config.runsDir, runId, 'tirion');
    await mkdir(resultDir, { recursive: true });
    const resultFile = path.join(resultDir, `${taskId}.result.json`);
    const timeoutSeconds = this.config.timeoutSeconds ?? 300;

    if (this.config.dryRun) {
      return {
        taskId,
        branchName,
        exitCode: 0,
        resultFile,
        dryRun: true,
        summary: `Dry-run: skipped invoking Tirion for ${taskId} on branch ${branchName} (${targetDir})`,
      };
    }

    const args = [
      '-C',
      targetDir,
      '--prompt',
      prompt,
      '--result-file',
      resultFile,
      '--timeout',
      String(timeoutSeconds),
      '--prompt-permission-mode',
      'auto-approve-ask',
      '--allow-network',
    ];

    const res = await this.executor(this.config.binPath, args, {
      cwd: targetDir,
      timeoutMs: (timeoutSeconds + 30) * 1000,
    });

    return {
      taskId,
      branchName,
      exitCode: res.exitCode,
      resultFile,
      dryRun: false,
      summary:
        res.exitCode === 0
          ? `Tirion completed ${taskId}`
          : `Tirion exited with ${res.exitCode}: ${res.stderr.slice(0, 300)}`,
    };
  }
}
