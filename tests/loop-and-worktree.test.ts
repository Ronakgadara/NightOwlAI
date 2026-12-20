import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runNightShiftLoop } from '../src/loop.js';
import type { CommandExecutor } from '../src/runner.js';
import { runScout } from '../src/scout.js';
import { TirionRunner } from '../src/tirion.js';
import { ensureTaskWorktree } from '../src/worktree.js';

test('ensureTaskWorktree creates worktree once and reuses it on resume', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'nightowl-wt-'));
  try {
    let gitCalls = 0;
    const mockExecutor: CommandExecutor = async (cmd, args) => {
      assert.equal(cmd, 'git');
      assert.equal(args[0], 'worktree');
      gitCalls += 1;
      await mkdir(args[4], { recursive: true });
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    const first = await ensureTaskWorktree(tmpDir, 'task-1', 'nightowl/run/task-1', mockExecutor);
    assert.equal(first.reused, false);
    assert.equal(gitCalls, 1);

    const second = await ensureTaskWorktree(tmpDir, 'task-1', 'nightowl/run/task-1', mockExecutor);
    assert.equal(second.reused, true);
    assert.equal(gitCalls, 1);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('runScout detects outdated dependencies from npm outdated --json', async () => {
  const mockExecutor: CommandExecutor = async (cmd, args) => {
    if (cmd === 'git') {
      return { exitCode: 0, stdout: '', stderr: '' };
    }
    if (args.includes('outdated')) {
      return {
        exitCode: 1,
        stdout: JSON.stringify({ typescript: { current: '5.7.2', latest: '5.8.0' } }),
        stderr: '',
      };
    }
    return { exitCode: 0, stdout: '', stderr: '' };
  };

  const report = await runScout('D:\\fake-repo', mockExecutor, {
    sonarToken: 'fake-token',
    sonarProjectKey: 'Ronakgadara_NightOwlAI',
    fetchFn: async () =>
      ({
        ok: true,
        json: async () => ({
          issues: [{ rule: 'typescript:S1234', component: 'src/index.ts', line: 10, message: 'Fix smell' }],
        }),
      }) as Response,
  });
  assert.equal(report.outdatedPackages.length, 1);
  assert.match(report.outdatedPackages[0], /typescript \(5\.7\.2 -> 5\.8\.0\)/);
  assert.ok(report.findings.some((f) => f.id === 'outdated-dependencies'));
  assert.equal(report.sonarOpenIssues, 1);
  assert.ok(report.findings.some((f) => f.id === 'sonarqube-open-issues'));
});

test('runNightShiftLoop executes cycles and resumes without repeating completed cycles', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'nightowl-loop-'));
  try {
    const mockExecutor: CommandExecutor = async () => ({ exitCode: 0, stdout: '', stderr: '' });
    const tirionRunner = new TirionRunner(
      { binPath: 'tirion.exe', repoDir: tmpDir, runsDir: tmpDir, dryRun: true },
      mockExecutor
    );

    const firstRun = await runNightShiftLoop({
      loopId: 'loop-001',
      repoDir: tmpDir,
      runsDir: tmpDir,
      tirionBin: 'tirion.exe',
      durationHours: 1,
      intervalMinutes: 1,
      maxCycles: 2,
      dryRun: true,
      executor: mockExecutor,
      tirionRunner,
      sleepFn: async () => {},
    });

    assert.equal(firstRun.status, 'completed');
    assert.deepEqual(firstRun.completedCycles, ['loop-001-cycle-001', 'loop-001-cycle-002']);

    // Resuming with maxCycles: 3 runs only cycle 3
    const resumedRun = await runNightShiftLoop({
      loopId: 'loop-001',
      repoDir: tmpDir,
      runsDir: tmpDir,
      tirionBin: 'tirion.exe',
      durationHours: 1,
      intervalMinutes: 1,
      maxCycles: 3,
      dryRun: true,
      executor: mockExecutor,
      tirionRunner,
      sleepFn: async () => {},
    });

    assert.deepEqual(resumedRun.completedCycles, [
      'loop-001-cycle-001',
      'loop-001-cycle-002',
      'loop-001-cycle-003',
    ]);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
