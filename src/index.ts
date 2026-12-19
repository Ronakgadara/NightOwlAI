import path from 'node:path';
import { CheckpointStore } from './checkpoint.js';

async function main(): Promise<void> {
  const runId = process.env.NIGHTOWL_RUN_ID ?? `run-${new Date().toISOString().slice(0, 10)}`;
  const runsDir = path.resolve(process.cwd(), 'runs');
  const store = new CheckpointStore(runsDir, runId);

  const checkpoint = await store.loadOrCreate(runId);
  const nextStep = store.getNextStep(checkpoint);

  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      event: 'nightowl.status',
      runId: checkpoint.runId,
      status: checkpoint.status,
      completedSteps: checkpoint.completedSteps,
      nextStep,
    })
  );
}

main().catch((error: unknown) => {
  console.error('NightOwl AI failed:', error);
  process.exitCode = 1;
});
