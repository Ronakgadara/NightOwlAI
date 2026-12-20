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

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Generates Markdown and HTML morning reports in runs/<runId>/.
 */
export async function generateMorningReport(input: MorningReportInput): Promise<string> {
  const reportDir = path.join(input.runsDir, input.runId);
  await mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, 'morning-report.md');
  const htmlPath = path.join(reportDir, 'morning-report.html');
  const generatedAt = new Date().toISOString();

  const lines: string[] = [
    `# NightOwl AI Morning Report — \`${input.runId}\``,
    '',
    `Generated at: \`${generatedAt}\``,
    '',
    '## 1. Scout Summary',
    `- Scanned At: \`${input.scout.scannedAt}\``,
    `- Typecheck Passed: **${input.scout.typecheckPassed ? 'Yes' : 'No'}**`,
    `- Dirty Working Tree Paths: **${input.scout.dirtyFiles.length}**`,
    `- Open SonarQube Issues: **${input.scout.sonarOpenIssues}**`,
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
  await writeFile(htmlPath, buildHtmlReport(input, generatedAt), 'utf8');
  return reportPath;
}

function buildHtmlReport(input: MorningReportInput, generatedAt: string): string {
  const tasksHtml =
    input.tasks.length === 0
      ? '<li>No actionable maintenance tasks required.</li>'
      : input.tasks
          .map((task) => {
            const result = input.developResults.find((r) => r.taskId === task.id);
            const status = result
              ? `exit=${result.exitCode}${result.dryRun ? ' (dry-run)' : ''} — ${result.summary}`
              : 'not executed';
            return `<li><strong>${escapeHtml(task.title)}</strong> <code>${escapeHtml(task.branchName)}</code>: ${escapeHtml(status)}</li>`;
          })
          .join('\n');

  const badge = (ok: boolean): string =>
    ok
      ? '<span class="badge pass">PASS</span>'
      : '<span class="badge fail">FAIL</span>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>NightOwl AI Morning Report — ${escapeHtml(input.runId)}</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 2rem; }
    .container { max-width: 820px; margin: 0 auto; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 1.25rem; margin-bottom: 1rem; }
    .badge { padding: 0.2rem 0.55rem; border-radius: 6px; font-weight: 700; font-size: 0.8rem; }
    .pass { background: #14532d; color: #86efac; }
    .fail { background: #7f1d1d; color: #fca5a5; }
    code { background: #0f172a; padding: 0.15rem 0.35rem; border-radius: 4px; }
  </style>
</head>
<body>
  <div class="container">
    <h1>NightOwl AI Morning Report</h1>
    <p>Run ID: <code>${escapeHtml(input.runId)}</code> · Generated: <code>${escapeHtml(generatedAt)}</code></p>
    <div class="card">
      <h2>1. Scout Summary</h2>
      <ul>
        <li>Typecheck: ${badge(input.scout.typecheckPassed)}</li>
        <li>Dirty Paths: <strong>${input.scout.dirtyFiles.length}</strong></li>
        <li>Open SonarQube Issues: <strong>${input.scout.sonarOpenIssues}</strong></li>
        <li>Total Findings: <strong>${input.scout.findings.length}</strong></li>
      </ul>
    </div>
    <div class="card">
      <h2>2. Tirion Tasks (Isolated Branches)</h2>
      <ul>${tasksHtml}</ul>
    </div>
    <div class="card">
      <h2>3. Verification</h2>
      <ul>
        <li>Typecheck: ${badge(input.verification.typecheckPassed)}</li>
        <li>Build: ${badge(input.verification.buildPassed)}</li>
        <li>Tests: ${badge(input.verification.testsPassed)}</li>
        <li>SonarQube Cloud: <strong>${escapeHtml(input.verification.sonar.qualityGateStatus)}</strong> (${escapeHtml(input.verification.sonar.details)})</li>
        <li>Overall: ${badge(input.verification.allPassed)}</li>
      </ul>
    </div>
  </div>
</body>
</html>`;
}
