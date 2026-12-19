import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CheckpointStore } from '../src/checkpoint.js';

test('CheckpointStore resumes from last completed step without repeating work', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'nightowl-test-'));
  try {
    const runId = 'test-run-001';
    const store1 = new CheckpointStore(tmpDir, runId);
    const cp1 = await store1.loadOrCreate(runId);

    assert.equal(store1.getNextStep(cp1), 'scout');
    await store1.markStepComplete(cp1, 'scout', { issuesFound: 2 });
    await store1.markStepComplete(cp1, 'plan', { tasks: ['fix-lint'] });

    // Simulate process restart ("pull-the-plug" crash recovery)
    const store2 = new CheckpointStore(tmpDir, runId);
    const cp2 = await store2.loadOrCreate(runId);

    assert.deepEqual(cp2.completedSteps, ['scout', 'plan']);
    assert.equal(store2.getNextStep(cp2), 'develop');
    assert.equal(cp2.status, 'running');
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
