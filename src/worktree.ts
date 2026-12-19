import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { CommandExecutor } from './runner.js';
import { execCommand } from './runner.js';

export interface WorktreeInfo {
  worktreePath: string;
  branchName: string;
  reused: boolean;
}

/**
 * Ensures an isolated Git worktree exists for a maintenance task, reusing it on crash resume.
 */
export async function ensureTaskWorktree(
  repoDir: string,
  taskId: string,
  branchName: string,
  executor: CommandExecutor = execCommand
): Promise<WorktreeInfo> {
  const worktreesRoot = path.join(repoDir, '.worktrees');
  const worktreePath = path.join(worktreesRoot, taskId);

  try {
    await access(worktreePath);
    return { worktreePath, branchName, reused: true };
  } catch {
    // Worktree does not exist yet; create it below.
  }

  await mkdir(worktreesRoot, { recursive: true });
  const res = await executor(
    'git',
    ['worktree', 'add', '-B', branchName, worktreePath, 'HEAD'],
    { cwd: repoDir }
  );

  if (res.exitCode !== 0) {
    throw new Error(
      `Failed to create worktree for ${taskId} on branch ${branchName}: ${res.stderr || res.stdout}`
    );
  }

  return { worktreePath, branchName, reused: false };
}
