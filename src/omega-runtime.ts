import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { InMemoryMemoryStore, type MemoryRecord } from '@future-agi/omega-memory';
import { agent, createOmega, tool, type OmegaAgent } from '@future-agi/omega-sdk';

export interface NightOwlOmegaRuntime {
  app: ReturnType<typeof createOmega>;
  memory: InMemoryMemoryStore;
  agents: Record<'scout' | 'planner' | 'developer' | 'verifier' | 'reporter', OmegaAgent>;
  recordRunEvent: (runId: string, summary: string, tags?: string[]) => Promise<void>;
}

/**
 * Initializes the Omega SDK application, 5 NightOwl AI agent specs, and persistent memory store.
 */
export function createNightOwlOmegaRuntime(
  repoDir: string,
  memoryFilePath = path.join(repoDir, 'memory', 'nightowl-memory.json')
): NightOwlOmegaRuntime {
  const memory = new InMemoryMemoryStore();
  const app = createOmega({ memory });
  let loaded = false;

  const tirionTool = tool({
    name: 'tirion_develop',
    description: 'Invoke headless Tirion CLI in an isolated Git worktree to fix a maintenance task.',
    inputSchema: {
      type: 'object',
      properties: {
        branchName: { type: 'string' },
        prompt: { type: 'string' },
      },
      required: ['branchName', 'prompt'],
    },
    execute: async (args) => ({
      queued: true,
      branchName: String((args as Record<string, unknown>).branchName ?? ''),
    }),
  });

  const agents: Record<'scout' | 'planner' | 'developer' | 'verifier' | 'reporter', OmegaAgent> = {
    scout: agent({
      id: 'nightowl-scout',
      name: 'NightOwl Scout',
      model: 'google/gemini-3-flash-preview',
      instructions: 'Scan git status, TypeScript health, outdated dependencies, and open SonarQube Cloud issues.',
    }),
    planner: agent({
      id: 'nightowl-planner',
      name: 'NightOwl Planner',
      model: 'google/gemini-3-flash-preview',
      instructions: 'Prioritize Scout findings into branch-isolated maintenance tasks.',
    }),
    developer: agent({
      id: 'nightowl-developer',
      name: 'NightOwl Developer',
      model: 'google/gemini-3-flash-preview',
      instructions: 'Delegate code edits to Tirion CLI on isolated worktree branches. Never auto-merge to main.',
      tools: [tirionTool],
    }),
    verifier: agent({
      id: 'nightowl-verifier',
      name: 'NightOwl Verifier',
      model: 'google/gemini-3-flash-preview',
      instructions: 'Verify typecheck, build, unit tests, and SonarQube Cloud quality gate.',
    }),
    reporter: agent({
      id: 'nightowl-reporter',
      name: 'NightOwl Reporter',
      model: 'google/gemini-3-flash-preview',
      instructions: 'Generate morning Markdown and HTML reports summarizing overnight maintenance.',
    }),
  };

  for (const omegaAgent of Object.values(agents)) {
    app.registerAgent(omegaAgent);
  }

  const ensureLoaded = async (): Promise<void> => {
    if (loaded) {
      return;
    }
    loaded = true;
    try {
      const raw = await readFile(memoryFilePath, 'utf8');
      const existing = JSON.parse(raw) as MemoryRecord[];
      for (const rec of existing) {
        await memory.put({
          kind: rec.kind,
          scope: rec.scope,
          content: rec.content,
          importance: rec.importance,
          tags: rec.tags,
          metadata: rec.metadata,
        });
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  };

  return {
    app,
    memory,
    agents,
    recordRunEvent: async (runId: string, summary: string, tags: string[] = []) => {
      await ensureLoaded();
      await memory.put({
        kind: 'episodic',
        scope: 'global',
        content: `[${runId}] ${summary}`,
        importance: 0.7,
        tags: ['nightowl', runId, ...tags],
        metadata: { runId },
      });
      const records = await memory.list();
      await mkdir(path.dirname(memoryFilePath), { recursive: true });
      const tmpPath = `${memoryFilePath}.${process.pid}.tmp`;
      await writeFile(tmpPath, JSON.stringify(records, null, 2), 'utf8');
      await rename(tmpPath, memoryFilePath);
    },
  };
}
