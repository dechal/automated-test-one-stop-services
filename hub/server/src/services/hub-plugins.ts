import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  HUB_PLUGIN_MANIFEST,
  type HubPluginInfo,
  type HubPluginManifest,
  parseTagSelection,
  type RunRecord,
  renderReportName,
  runDirFromReportPath,
} from '@hub/shared';
import type { FastifyInstance } from 'fastify';
import { HUB_PLUGINS_DIR } from '../config.js';
import { SAFE_ID } from '../lib/safe-id.js';
import type {
  HubServerPlugin,
  HubServerPluginContext,
  RunArtifactFile,
} from '../plugin-sdk.js';
import { runChild } from './exec.js';
import { loadJson, saveJson } from './persistence.js';
import { isUnderOutputs } from './path-guard.js';
import { type RunOutcome, readRunResults } from './results-json.js';
import { runner } from './runner.js';
import { resolveReportPath } from './testcase-status-sync.js';

const DISABLED = 'hub-plugins-disabled';
const SERVER_ENTRY = path.join('server', 'index.ts');
const GIT_URL = /^(https:\/\/|git@)[\w.@:/~-]+$/;
const CLONE_TIMEOUT_MS = 120_000;
const NOT_LOADED = 'Rebuild and restart the Hub to load this plugin';

interface LoadedPlugin {
  manifest: HubPluginManifest;
  server?: HubServerPlugin;
  ctx: HubServerPluginContext;
  error?: string;
}

const loaded = new Map<string, LoadedPlugin>();

function readManifest(dir: string): HubPluginManifest | undefined {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, HUB_PLUGIN_MANIFEST), 'utf8'));
    if (typeof raw.id !== 'string' || !SAFE_ID.test(raw.id)) return undefined;
    return {
      id: raw.id,
      title: typeof raw.title === 'string' ? raw.title : raw.id,
      version: typeof raw.version === 'string' ? raw.version : '0.0.0',
      ...(typeof raw.description === 'string' ? { description: raw.description } : {}),
    };
  } catch {
    return undefined;
  }
}

function discover(): { manifest: HubPluginManifest; dir: string }[] {
  if (!fs.existsSync(HUB_PLUGINS_DIR)) return [];
  return fs
    .readdirSync(HUB_PLUGINS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && SAFE_ID.test(entry.name))
    .flatMap((entry) => {
      const dir = path.join(HUB_PLUGINS_DIR, entry.name);
      const manifest = readManifest(dir);
      return manifest && manifest.id === entry.name ? [{ manifest, dir }] : [];
    });
}

const REPORT_SIBLINGS_SKIPPED: ReadonlySet<string> = new Set(['html-results', 'file-logs']);

const REPORT_EXTENSION = '.html';

export function reportFiles(reportPath: string | undefined): RunArtifactFile[] {
  if (!reportPath || !isUnderOutputs(reportPath) || !fs.existsSync(reportPath)) return [];
  const dir = path.dirname(reportPath);
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && path.extname(e.name).toLowerCase() === REPORT_EXTENSION)
    .map((e) => {
      const filePath = path.join(dir, e.name);
      return { name: e.name, path: filePath, size: fs.statSync(filePath).size };
    })
    .sort((a, b) => Number(b.path === reportPath) - Number(a.path === reportPath));
}

export function caseArtifacts(
  reportPath: string | undefined,
  outcome: RunOutcome,
): RunArtifactFile[] {
  const dirs = (outcome.artifactDirs ?? []).filter((d) => d === path.basename(d) && d !== '..');
  if (!reportPath || dirs.length === 0 || !isUnderOutputs(reportPath)) return [];
  const runDir = runDirFromReportPath(reportPath);
  if (!fs.existsSync(runDir)) return [];
  const files: RunArtifactFile[] = [];
  for (const sibling of fs.readdirSync(runDir, { withFileTypes: true })) {
    if (!sibling.isDirectory() || REPORT_SIBLINGS_SKIPPED.has(sibling.name)) continue;
    for (const dir of dirs) {
      const caseDir = path.join(runDir, sibling.name, dir);
      if (!fs.existsSync(caseDir)) continue;
      for (const entry of fs.readdirSync(caseDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const filePath = path.join(caseDir, entry.name);
        files.push({ name: entry.name, path: filePath, size: fs.statSync(filePath).size });
      }
    }
  }
  return files;
}

function contextFor(id: string): HubServerPluginContext {
  return {
    id,
    store: { load: loadJson, save: saveJson },
    readRunOutcomes: (reportPath) => readRunResults(reportPath).outcomes,
    caseArtifacts,
    reportFiles,
    findRun: (runId) => runner.getHistory().find((r) => r.id === runId),
    reportPathOf: resolveReportPath,
    renderDateTokens: (template, date) => renderReportName(template, date) ?? template,
    parseTagSelection,
    log: (message) => console.log(`[plugin:${id}] ${message}`),
  };
}

function disabledIds(): string[] {
  return loadJson<string[]>(DISABLED, []);
}

export function isPluginEnabled(id: string): boolean {
  return !disabledIds().includes(id);
}

export async function loadPlugins(app: FastifyInstance): Promise<void> {
  for (const { manifest, dir } of discover()) {
    const item: LoadedPlugin = { manifest, ctx: contextFor(manifest.id) };
    loaded.set(manifest.id, item);
    const entry = path.join(dir, SERVER_ENTRY);
    if (!fs.existsSync(entry)) continue;
    try {
      const mod = (await import(pathToFileURL(entry).href)) as { default?: HubServerPlugin };
      if (!mod.default?.routes && !mod.default?.onRunFinished) {
        throw new Error(
          `${SERVER_ENTRY} has no default HubServerPlugin export; set "type": "module" in the plugin package.json`,
        );
      }
      item.server = mod.default;
      const routes = item.server.routes;
      if (!routes) continue;
      await app.register(
        async (scope) => {
          scope.addHook('onRequest', async (_req, reply) => {
            if (!isPluginEnabled(manifest.id)) {
              reply
                .status(404)
                .send({ code: 'PLUGIN_DISABLED', message: `${manifest.title} is off` });
            }
          });
          await routes(scope, item.ctx);
        },
        { prefix: `/api/plugins/${manifest.id}` },
      );
    } catch (err) {
      item.error = (err as Error).message;
      app.log.error(`[plugins] ${manifest.id} failed to load: ${item.error}`);
    }
  }
}

export function listPlugins(): HubPluginInfo[] {
  return discover().map(({ manifest, dir }) => {
    const item = loaded.get(manifest.id);
    const error = item ? item.error : NOT_LOADED;
    return {
      ...manifest,
      enabled: isPluginEnabled(manifest.id),
      hasServer: fs.existsSync(path.join(dir, SERVER_ENTRY)),
      ...(error ? { error } : {}),
    };
  });
}

export function setPluginEnabled(id: string, enabled: boolean): boolean {
  if (!discover().some((p) => p.manifest.id === id)) return false;
  const others = disabledIds().filter((d) => d !== id);
  saveJson(DISABLED, enabled ? others : [...others, id]);
  return true;
}

export async function runPluginRunHooks(
  record: RunRecord,
  reportPath: string | undefined,
): Promise<void> {
  const { request } = record;
  if (request.silent || record.status === 'cancelled') return;
  for (const id of request.plugins ?? []) {
    const item = loaded.get(id);
    if (!item?.server?.onRunFinished || !isPluginEnabled(id)) continue;
    await item.server.onRunFinished(record, reportPath, item.ctx).catch((err: Error) => {
      console.error(`[plugins] ${id} failed on run ${record.id}:`, err);
    });
  }
}

export async function installPlugin(gitUrl: string): Promise<HubPluginManifest> {
  const url = gitUrl.trim();
  if (!GIT_URL.test(url)) throw new Error('Use an https:// or git@ repository URL');
  fs.mkdirSync(HUB_PLUGINS_DIR, { recursive: true });
  const staging = path.join(HUB_PLUGINS_DIR, `.installing-${randomUUID()}`);
  try {
    const clone = await runChild('git', ['clone', '--depth', '1', '--', url, staging], {
      timeoutMs: CLONE_TIMEOUT_MS,
    });
    if (!clone.ok) throw new Error(`git clone failed: ${clone.output.trim().slice(-300)}`);
    const manifest = readManifest(staging);
    if (!manifest) throw new Error(`The repository has no valid ${HUB_PLUGIN_MANIFEST}`);
    const target = path.join(HUB_PLUGINS_DIR, manifest.id);
    if (fs.existsSync(target)) throw new Error(`Plugin ${manifest.id} is already installed`);
    fs.renameSync(staging, target);
    return manifest;
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

export function uninstallPlugin(id: string): boolean {
  if (!SAFE_ID.test(id)) return false;
  const dir = path.join(HUB_PLUGINS_DIR, id);
  if (!fs.existsSync(path.join(dir, HUB_PLUGIN_MANIFEST))) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}
