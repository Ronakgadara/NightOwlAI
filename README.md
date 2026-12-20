# NightOwl AI

Autonomous overnight software maintenance team built for **WeMakeDevs Night Shift 2026** using **Tirion**, **Omega**, and **SonarQube Cloud**.

## Architecture

NightOwl AI registers 5 agents on the **Omega SDK** (`@future-agi/omega-sdk` + `@future-agi/omega-memory`) and executes them over atomic, crash-recoverable checkpoints:
1. **Scout (`nightowl-scout`)** — Scans repository git status, TypeScript health, outdated npm dependencies, and open **SonarQube Cloud** issues.
2. **Planner (`nightowl-planner`)** — Prioritizes findings into branch-isolated maintenance tasks.
3. **Developer (`nightowl-developer`)** — Creates isolated Git worktrees (`.worktrees/<taskId>`) and delegates code edits to headless **Tirion CLI** (`tirion.exe --prompt`). Never auto-merges to `main`.
4. **Verifier (`nightowl-verifier`)** — Runs `typecheck`, `build`, `test`, and checks the **SonarQube Cloud** quality gate on `main`.
5. **Reporter (`nightowl-reporter`)** — Generates both `morning-report.md` and a one-page `morning-report.html` dashboard in `runs/<runId>/`.

## Quick Start

```bash
cp .env.example .env
npm install
npm run build
npm test
```

### Single Cycle
```powershell
$env:NIGHTOWL_RUN_ID="manual-001"
npm start
```

### 6-Hour Continuous Night Shift Loop (Crash-Recoverable)
```powershell
$env:NIGHTOWL_RUN_ID="nightshift-001"
node dist/src/index.js --loop
```
If the process is stopped mid-run (`Ctrl+C` or terminal close), re-running the same command with the same `NIGHTOWL_RUN_ID` resumes from the last completed step/cycle without repeating finished work.

## Tools & AI Disclosure
- **Tirion (`tirion.exe`)** — Primary coding agent for autonomous code edits and maintenance tasks.
- **Omega (`@future-agi/omega-sdk`, `@future-agi/omega-memory`, `@future-agi/omega`)** — Agent registration, orchestration, and persistent memory.
- **SonarQube Cloud** — Static analysis and quality gate verification on `main`.
- **Google Antigravity (Gemini)** — Assisted with initial project scaffolding and debugging.
