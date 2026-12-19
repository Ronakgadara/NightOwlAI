import path from 'node:path';
import { runNightOwlWorkflow } from './orchestrator.js';

async function main(): Promise<void> {
  const repoDir = process.cwd();
  const runsDir = path.resolve(repoDir, 'runs');
  const runId = process.env.NIGHTOWL_RUN_ID ?? `run-${new Date().toISOString().slice(0, 10)}`;
  const tirionBin = process.env.TIRION_BIN ?? 'D:\\NightOwlAI\\tools\\tirion\\tirion.exe';
  const dryRun = process.env.NIGHTOWL_DRY_RUN === '1';

  await runNightOwlWorkflow({
    runId,
    repoDir,
    runsDir,
    tirionBin,
    dryRun,
    sonarToken: process.env.SONAR_TOKEN,
    sonarProjectKey: process.env.SONAR_PROJECT_KEY,
  });
}

main().catch((error: unknown) => {
  console.error('NightOwl AI failed:', error);
  process.exitCode = 1;
});
