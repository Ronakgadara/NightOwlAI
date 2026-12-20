import type { CommandExecutor } from './runner.js';
import { execCommand } from './runner.js';

export interface ScoutFinding {
  id: string;
  category: 'git' | 'typecheck' | 'dependencies' | 'sonarqube';
  severity: 'low' | 'medium' | 'high';
  summary: string;
}

export interface ScoutOptions {
  sonarToken?: string;
  sonarProjectKey?: string;
  fetchFn?: typeof fetch;
}

export interface ScoutReport {
  scannedAt: string;
  repoDir: string;
  dirtyFiles: string[];
  typecheckPassed: boolean;
  outdatedPackages: string[];
  sonarOpenIssues: number;
  findings: ScoutFinding[];
}

/**
 * Scans the repository for git state, TypeScript errors, outdated dependencies, and SonarQube issues.
 */
export async function runScout(
  repoDir: string,
  executor: CommandExecutor = execCommand,
  options: ScoutOptions = {}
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

  const sonarIssues = await checkSonarOpenIssues(
    options.sonarToken,
    options.sonarProjectKey,
    options.fetchFn ?? fetch
  );
  if (sonarIssues.length > 0) {
    findings.push({
      id: 'sonarqube-open-issues',
      category: 'sonarqube',
      severity: 'high',
      summary: `${sonarIssues.length} open SonarQube issue(s): ${sonarIssues.slice(0, 3).join('; ')}`,
    });
  }

  return {
    scannedAt: new Date().toISOString(),
    repoDir,
    dirtyFiles,
    typecheckPassed,
    outdatedPackages,
    sonarOpenIssues: sonarIssues.length,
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

async function checkSonarOpenIssues(
  sonarToken?: string,
  projectKey?: string,
  fetchFn: typeof fetch = fetch
): Promise<string[]> {
  if (!sonarToken || !projectKey) {
    return [];
  }

  try {
    const url = `https://sonarcloud.io/api/issues/search?componentKeys=${encodeURIComponent(projectKey)}&resolved=false&ps=10`;
    const auth = Buffer.from(`${sonarToken}:`).toString('base64');
    const response = await fetchFn(url, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (!response.ok) {
      return [];
    }
    const data = (await response.json()) as {
      issues?: Array<{ rule?: string; component?: string; line?: number; message?: string }>;
    };
    return (data.issues ?? []).map(
      (issue) =>
        `${issue.rule ?? 'rule'} (${issue.component ?? 'file'}:${issue.line ?? 0}): ${issue.message ?? ''}`
    );
  } catch {
    return [];
  }
}
