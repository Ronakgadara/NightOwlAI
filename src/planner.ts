import type { ScoutFinding, ScoutReport } from './scout.js';

export interface MaintenanceTask {
  id: string;
  title: string;
  priority: number;
  branchName: string;
  prompt: string;
}

const SEVERITY_PRIORITY: Record<ScoutFinding['severity'], number> = {
  high: 1,
  medium: 2,
  low: 3,
};

/**
 * Converts Scout findings into prioritized, branch-isolated maintenance tasks for Tirion.
 */
export function runPlanner(runId: string, scoutReport: ScoutReport): MaintenanceTask[] {
  const actionable = scoutReport.findings
    .filter((finding) => finding.category !== 'git')
    .sort((a, b) => SEVERITY_PRIORITY[a.severity] - SEVERITY_PRIORITY[b.severity]);

  return actionable.map((finding, index) => ({
    id: `task-${index + 1}-${finding.id}`,
    title: `Resolve ${finding.id}`,
    priority: SEVERITY_PRIORITY[finding.severity],
    branchName: `nightowl/${runId}/${finding.id}`,
    prompt: [
      `Fix the following repository issue on branch nightowl/${runId}/${finding.id} (never merge to main):`,
      `Finding: ${finding.summary}`,
      'Run npm run typecheck and npm test after making changes.',
    ].join('\n'),
  }));
}
