import type { CommandExecutor } from './runner.js';
import { execCommand } from './runner.js';

export interface SonarStatus {
  configured: boolean;
  qualityGateStatus: 'OK' | 'ERROR' | 'WARN' | 'NONE' | 'SKIPPED';
  details: string;
}

export interface VerificationReport {
  verifiedAt: string;
  typecheckPassed: boolean;
  buildPassed: boolean;
  testsPassed: boolean;
  sonar: SonarStatus;
  allPassed: boolean;
}

export interface VerifierOptions {
  repoDir: string;
  sonarToken?: string;
  sonarProjectKey?: string;
  executor?: CommandExecutor;
}

/**
 * Verifies TypeScript typecheck, build, unit tests, and optional SonarQube Cloud quality gate.
 */
export async function runVerifier(options: VerifierOptions): Promise<VerificationReport> {
  const executor = options.executor ?? execCommand;
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

  const typecheckRes = await executor(npmCmd, ['run', 'typecheck'], { cwd: options.repoDir });
  const buildRes = await executor(npmCmd, ['run', 'build'], { cwd: options.repoDir });
  const testRes = await executor(npmCmd, ['test'], { cwd: options.repoDir });

  const sonar = await checkSonarQualityGate(options.sonarToken, options.sonarProjectKey);

  const typecheckPassed = typecheckRes.exitCode === 0;
  const buildPassed = buildRes.exitCode === 0;
  const testsPassed = testRes.exitCode === 0;
  const sonarPassed = sonar.qualityGateStatus === 'OK' || sonar.qualityGateStatus === 'SKIPPED';

  return {
    verifiedAt: new Date().toISOString(),
    typecheckPassed,
    buildPassed,
    testsPassed,
    sonar,
    allPassed: typecheckPassed && buildPassed && testsPassed && sonarPassed,
  };
}

async function checkSonarQualityGate(
  sonarToken?: string,
  projectKey?: string
): Promise<SonarStatus> {
  if (!sonarToken || !projectKey) {
    return {
      configured: false,
      qualityGateStatus: 'SKIPPED',
      details: 'SONAR_TOKEN or SONAR_PROJECT_KEY not set; SonarQube Cloud check skipped.',
    };
  }

  try {
    const url = `https://sonarcloud.io/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}`;
    const auth = Buffer.from(`${sonarToken}:`).toString('base64');
    const response = await fetch(url, {
      headers: { Authorization: `Basic ${auth}` },
    });

    if (!response.ok) {
      return {
        configured: true,
        qualityGateStatus: 'ERROR',
        details: `SonarQube Cloud API returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as {
      projectStatus?: { status?: 'OK' | 'ERROR' | 'WARN' | 'NONE' };
    };
    const status = data.projectStatus?.status ?? 'ERROR';
    const details =
      status === 'NONE'
        ? 'SonarQube Cloud connected, but no scan has been uploaded yet.'
        : `SonarQube Cloud quality gate status: ${status}`;
    return {
      configured: true,
      qualityGateStatus: status,
      details,
    };
  } catch (error) {
    return {
      configured: true,
      qualityGateStatus: 'ERROR',
      details: `SonarQube Cloud check failed: ${(error as Error).message}`,
    };
  }
}
