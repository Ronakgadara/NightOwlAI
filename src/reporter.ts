import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { MaintenanceTask } from './planner.js';
import type { ScoutReport } from './scout.js';
import type { TirionTaskResult } from './tirion.js';
import type { VerificationReport } from './verifier.js';

export interface MorningReportInput {
  runId: string;
  runsDir: string;
  scout: ScoutReport;
  tasks: MaintenanceTask[];
  developResults: TirionTaskResult[];
  verification: VerificationReport;
}

/**
 * Generates a Markdown morning report in runs/<runId>/morning-report.md.
 */
export async function generateMorningReport(input: MorningReportInput): Promise<string> {
  const reportDir = path.join(input.runsDir, input.runId);
  await mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, 'morning-report.md');

  const lines: string[] = [
    `# NightOwl AI Morning Report — \`${input.runId}\``,
    '',
    `Generated at: \`${new Date().toISOString()}\``,
    '',
    '## 1. Scout Summary',
    `- Scanned At: \`${input.scout.scannedAt}\``,
    `- Typecheck Passed: **${input.scout.typecheckPassed ? 'Yes' : 'No'}**`,
    `- Dirty Working Tree Paths: **${input.scout.dirtyFiles.length}**`,
    `- Findings: **${input.scout.findings.length}**`,
    '',
    '## 2. Planned & Executed Tasks (Tirion)',
  ];

  if (input.tasks.length === 0) {
    lines.push('- No actionable maintenance tasks required.');
  } else {
    for (const task of input.tasks) {
      const result = input.developResults.find((r) => r.taskId === task.id);
      const statusText = result
        ? `exit=${result.exitCode}${result.dryRun ? ' (dry-run)' : ''} — ${result.summary}`
        : 'not executed';
      lines.push(`- **${task.title}** (\`${task.branchName}\`): ${statusText}`);
    }
  }

  lines.push(
    '',
    '## 3. Verification',
    `- Typecheck: **${input.verification.typecheckPassed ? 'PASS' : 'FAIL'}**`,
    `- Build: **${input.verification.buildPassed ? 'PASS' : 'FAIL'}**`,
    `- Tests: **${input.verification.testsPassed ? 'PASS' : 'FAIL'}**`,
    `- SonarQube Cloud: **${input.verification.sonar.qualityGateStatus}** (${input.verification.sonar.details})`,
    `- Overall: **${input.verification.allPassed ? 'PASS' : 'FAIL'}**`,
    '',
    '> **Safety Note:** NightOwl AI never auto-merges changes into `main`. Review any task branches before merging.',
    ''
  );

  await writeFile(reportPath, lines.join('\n'), 'utf8');
  return reportPath;
}
