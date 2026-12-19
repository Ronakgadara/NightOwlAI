# NightOwl AI

Autonomous overnight software maintenance team built for **WeMakeDevs Night Shift 2026** using **Tirion**, **Omega**, and **SonarQube Cloud**.

## Architecture

NightOwl AI coordinates 5 logical roles over durable, crash-recoverable checkpoints:
1. **Scout** — Scans repository health, dependencies, lint/type issues, and SonarQube findings.
2. **Planner** — Prioritizes safe, high-impact maintenance tasks.
3. **Developer** — Delegates isolated code edits to **Tirion CLI** on separate branches/worktrees (never auto-merging to `main`).
4. **Verifier** — Runs automated tests, typechecks, and SonarQube Cloud quality gates.
5. **Reporter** — Generates a timestamped Markdown morning report in `runs/`.

## Quick Start

```bash
npm install
npm run build
npm test
npm start
```

## Directory Layout

- `src/` — Orchestrator, checkpointing, and CLI wrappers
- `agents/` — Role definitions and prompts
- `workflows/` — Overnight maintenance workflow specs
- `memory/` — Persistent run summaries and learnings
- `runs/` — Timestamped logs, checkpoints, and morning reports
- `tests/` — Automated unit and crash-recovery tests
