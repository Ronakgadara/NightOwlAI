# NightOwl AI — Agent Instructions

## Workspace & Environment
- **Project Root:** `D:\NightOwlAI\project` (stay strictly inside this directory; never escape to parent or `C:\` paths).
- **Platform:** Windows with Git Bash (`bash.exe` on `PATH`) and PowerShell. Prefer cross-platform Node.js scripts or standard POSIX commands inside Git Bash.
- **Runtime:** Node.js `>=22.18.0` (ESM, TypeScript `NodeNext`).
- **Tools:**
  - `tirion` (`D:\NightOwlAI\tools\tirion\tirion.exe`) — primary coding agent for code edits.
  - `omega` (`@future-agi/omega`) — agent orchestration and durable run state (`OMEGA_HOME=D:\NightOwlAI\omega-home`).
  - **SonarQube Cloud** — static analysis and quality gate verification on `main`.

## Commands
- Typecheck: `npm run typecheck`
- Build: `npm run build`
- Test: `npm test`
- Dev run: `npm run dev`

## Architecture & Safety Rules
1. **Never auto-merge to `main`:** All autonomous code edits must happen on isolated Git branches or worktrees and await human review.
2. **Crash Recovery ("Pull-the-Plug"):** Every workflow step must persist atomic checkpoints under `runs/<runId>/checkpoint.json` so an interrupted run resumes from the last completed step without repeating completed work.
3. **Timestamped Logging:** Write structured, timestamped execution logs for every run in `runs/`.
4. **No Secrets in Git:** Never commit `.env`, API keys, or `.omega/chat-memory.json.key`.
