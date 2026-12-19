import type { CommandExecutor } from './runner.js';
import { execCommand } from './runner.js';

export interface ScoutFinding {
  id: string;
  category: 'git' | 'typecheck' | 'dependencies';
  severity: 'low' | 'medium' | 'high';
  summary: string;
}

export interface ScoutReport {
  scannedAt: string;
  repoDir: string;
  dirtyFiles: string[];
  typecheckPassed: boolean;
  findings: ScoutFinding[];
}

/**
 * Scans the repository for dirty working tree state and TypeScript typecheck issues.
 */
export async function runScout(
  repoDir: string,
  executor: CommandExecutor = execCommand
): Promise<ScoutReport> {
  const findings: ScoutFinding[] = [];

  const gitRes = await executor('git', ['status', '--short'], { cwd: repoDir });
  const dirtyFiles = gitRes.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (dirtyFiles.length > 0) {
    findings.push({
      id: 'git-dirty-tree',
      category: 'git',
      severity: 'low',
      summary: `Working tree has ${dirtyFiles.length} uncommitted path(s).`,
    });
  }

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const tscRes = await executor(npmCmd, ['run', 'typecheck'], { cwd: repoDir });
  const typecheckPassed = tscRes.exitCode === 0;

  if (!typecheckPassed) {
    findings.push({
      id: 'ts-typecheck-failed',
      category: 'typecheck',
      severity: 'high',
      summary: `Typecheck failed: ${(tscRes.stderr || tscRes.stdout).slice(0, 240)}`,
    });
  }

  return {
    scannedAt: new Date().toISOString(),
    repoDir,
    dirtyFiles,
    typecheckPassed,
    findings,
  };
}
