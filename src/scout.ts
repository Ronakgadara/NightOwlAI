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
  outdatedPackages: string[];
  findings: ScoutFinding[];
}

/**
 * Scans the repository for dirty working tree state, TypeScript errors, and outdated dependencies.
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

  const outdatedPackages = await checkOutdatedDependencies(npmCmd, repoDir, executor);
  if (outdatedPackages.length > 0) {
    findings.push({
      id: 'outdated-dependencies',
      category: 'dependencies',
      severity: 'medium',
      summary: `${outdatedPackages.length} outdated package(s): ${outdatedPackages.join(', ')}`,
    });
  }

  return {
    scannedAt: new Date().toISOString(),
    repoDir,
    dirtyFiles,
    typecheckPassed,
    outdatedPackages,
    findings,
  };
}

async function checkOutdatedDependencies(
  npmCmd: string,
  repoDir: string,
  executor: CommandExecutor
): Promise<string[]> {
  const res = await executor(npmCmd, ['outdated', '--json'], {
    cwd: repoDir,
    timeoutMs: 30_000,
  });
  const trimmed = res.stdout.trim();
  if (!trimmed.startsWith('{')) {
    return [];
  }

  try {
    const parsed = JSON.parse(trimmed) as Record<
      string,
      { current?: string; latest?: string }
    >;
    return Object.entries(parsed).map(
      ([pkg, info]) => `${pkg} (${info.current ?? '?'} -> ${info.latest ?? '?'})`
    );
  } catch {
    return [];
  }
}
