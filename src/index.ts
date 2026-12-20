import path from 'node:path';
import { runNightShiftLoop } from './loop.js';
import { runNightOwlWorkflow } from './orchestrator.js';

function resolveProjectRoot(): string {
  if (process.env.NIGHTOWL_REPO_DIR) {
    return path.resolve(process.env.NIGHTOWL_REPO_DIR);
  }
  return path.resolve(import.meta.dirname, '..', '..');
}

function loadDotEnv(repoDir: string): void {
  try {
    process.loadEnvFile(path.join(repoDir, '.env'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
}

async function main(): Promise<void> {
  const repoDir = resolveProjectRoot();
  loadDotEnv(repoDir);
  if (!process.env.TIRION_HOME) {
    process.env.TIRION_HOME = 'D:\\NightOwlAI\\tirion-home';
  }

  const runsDir = path.resolve(repoDir, 'runs');
  const runId = process.env.NIGHTOWL_RUN_ID ?? `run-${new Date().toISOString().slice(0, 10)}`;
  const tirionBin = process.env.TIRION_BIN ?? 'D:\\NightOwlAI\\tools\\tirion\\tirion.exe';
  const dryRun = process.env.NIGHTOWL_DRY_RUN === '1';
  const isLoop = process.argv.includes('--loop') || process.env.NIGHTOWL_LOOP === '1';

  if (isLoop) {
    const durationHours = Number(process.env.NIGHTOWL_DURATION_HOURS ?? '6');
    const intervalMinutes = Number(process.env.NIGHTOWL_INTERVAL_MINUTES ?? '30');
    const maxCycles = process.env.NIGHTOWL_MAX_CYCLES
      ? Number(process.env.NIGHTOWL_MAX_CYCLES)
      : undefined;

    await runNightShiftLoop({
      loopId: runId,
      repoDir,
      runsDir,
      tirionBin,
      durationHours,
      intervalMinutes,
      maxCycles,
      dryRun,
      sonarToken: process.env.SONAR_TOKEN,
      sonarProjectKey: process.env.SONAR_PROJECT_KEY,
    });
    return;
  }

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
