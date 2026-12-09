import type { RunRecord, TagSelection } from '@hub/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { RunOutcome } from './services/results-json.js';

export type { FastifyInstance, FastifyReply, RunOutcome, RunRecord };

export interface RunArtifactFile {
  name: string;
  path: string;
  size: number;
}

export interface HubPluginStore {
  load<T>(key: string, fallback: T): T;
  save(key: string, value: unknown): void;
}

export interface HubServerPluginContext {
  id: string;
  store: HubPluginStore;
  readRunOutcomes(reportPath: string | undefined): RunOutcome[] | null;
  caseArtifacts(reportPath: string | undefined, outcome: RunOutcome): RunArtifactFile[];
  reportFiles(reportPath: string | undefined): RunArtifactFile[];
  findRun(runId: string): RunRecord | undefined;
  reportPathOf(record: RunRecord): Promise<string | undefined>;
  renderDateTokens(template: string, date: Date): string;
  parseTagSelection(expr: string | undefined): TagSelection;
  log(message: string): void;
}

export interface HubServerPlugin {
  routes?(app: FastifyInstance, ctx: HubServerPluginContext): Promise<void> | void;
  onRunFinished?(
    record: RunRecord,
    reportPath: string | undefined,
    ctx: HubServerPluginContext,
  ): Promise<unknown>;
}
