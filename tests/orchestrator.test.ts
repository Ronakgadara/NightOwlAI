import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runNightOwlWorkflow } from '../src/orchestrator.js';
import type { CommandExecutor } from '../src/runner.js';
import { TirionRunner } from '../src/tirion.js';

test('runNightOwlWorkflow executes all 5 steps and generates morning report', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'nightowl-orch-'));
  try {
    const mockExecutor: CommandExecutor = async (cmd, args) => {
      if (cmd === 'git') {
        return { exitCode: 0, stdout: '', stderr: '' };
      }
      if (args.includes('typecheck')) {
        return { exitCode: 1, stdout: '', stderr: 'TS2322: Type error in src/demo.ts' };
      }
      return { exitCode: 0, stdout: 'ok', stderr: '' };
    };

    const tirionRunner = new TirionRunner(
      { binPath: 'tirion.exe', repoDir: tmpDir, runsDir: tmpDir, dryRun: true },
      mockExecutor
    );

    const checkpoint = await runNightOwlWorkflow({
      runId: 'orch-test-001',
      repoDir: tmpDir,
      runsDir: tmpDir,
      tirionBin: 'tirion.exe',
      executor: mockExecutor,
      tirionRunner,
    });

    assert.equal(checkpoint.status, 'completed');
    assert.deepEqual(checkpoint.completedSteps, ['scout', 'plan', 'develop', 'verify', 'report']);

    const report = await readFile(path.join(tmpDir, 'orch-test-001', 'morning-report.md'), 'utf8');
    assert.match(report, /NightOwl AI Morning Report/);
    assert.match(report, /Resolve ts-typecheck-failed/);

    const htmlReport = await readFile(path.join(tmpDir, 'orch-test-001', 'morning-report.html'), 'utf8');
    assert.match(htmlReport, /<h1>NightOwl AI Morning Report<\/h1>/);

    const logContent = await readFile(path.join(tmpDir, 'orch-test-001', 'run.jsonl'), 'utf8');
    assert.match(logContent, /workflow\.completed/);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('runNightOwlWorkflow resumes after mid-run crash without repeating scout or plan', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'nightowl-crash-'));
  try {
    let scoutCalls = 0;
    const crashingExecutor: CommandExecutor = async (cmd, args) => {
      if (cmd === 'git' && args[0] === 'status') {
        scoutCalls += 1;
        return { exitCode: 0, stdout: '', stderr: '' };
      }
      if (args.includes('typecheck')) {
        return { exitCode: 1, stdout: '', stderr: 'TS error' };
      }
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    class CrashingTirionRunner extends TirionRunner {
      override async runTask(): Promise<never> {
        throw new Error('Simulated power loss during develop step');
      }
    }

    await assert.rejects(
      runNightOwlWorkflow({
        runId: 'crash-test-001',
        repoDir: tmpDir,
        runsDir: tmpDir,
        tirionBin: 'tirion.exe',
        executor: crashingExecutor,
        tirionRunner: new CrashingTirionRunner(
          { binPath: 'tirion.exe', repoDir: tmpDir, runsDir: tmpDir },
          crashingExecutor
        ),
      }),
      /Simulated power loss/
    );

    assert.equal(scoutCalls, 1);

    // Resume with a healthy TirionRunner
    const resumed = await runNightOwlWorkflow({
      runId: 'crash-test-001',
      repoDir: tmpDir,
      runsDir: tmpDir,
      tirionBin: 'tirion.exe',
      executor: crashingExecutor,
      tirionRunner: new TirionRunner(
        { binPath: 'tirion.exe', repoDir: tmpDir, runsDir: tmpDir, dryRun: true },
        crashingExecutor
      ),
    });

    assert.equal(resumed.status, 'completed');
    // Scout must not have been re-run on resume
    assert.equal(scoutCalls, 1);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
