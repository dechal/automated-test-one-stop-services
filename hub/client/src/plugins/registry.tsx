import type { HubPluginInfo, RunRecord } from '@hub/shared';
import { useQuery } from '@tanstack/react-query';
import { Component, type ReactNode } from 'react';
import { qPlugins } from '~/api/queries.js';
import type { HubClientPlugin, PluginRunTarget } from './sdk.js';

const modules = import.meta.glob<HubClientPlugin>('../../../plugins/*/client/index.tsx', {
  eager: true,
  import: 'default',
});

export class PluginSlot extends Component<{ id: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error(`[plugin:${this.props.id}]`, error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export const clientPlugins: readonly HubClientPlugin[] = Object.values(modules);

export interface ActivePlugin extends HubClientPlugin {
  info: HubPluginInfo;
}

export function useActivePlugins(): ActivePlugin[] {
  const infos = useQuery(qPlugins()).data ?? [];
  return clientPlugins.flatMap((plugin) => {
    const info = infos.find((i) => i.id === plugin.id);
    return info?.enabled && !info.error ? [{ ...plugin, info }] : [];
  });
}

export function PluginRunOptions({
  target,
  selected,
  disabled,
  onChange,
}: {
  target: PluginRunTarget;
  selected: readonly string[];
  disabled: boolean;
  onChange: (next: string[]) => void;
}) {
  return useActivePlugins().map(({ id, RunOption }) =>
    RunOption ? (
      <PluginSlot key={id} id={id}>
        <RunOption
          target={target}
          checked={selected.includes(id)}
          disabled={disabled}
          onChange={(checked) =>
            onChange(checked ? [...selected, id] : selected.filter((s) => s !== id))
          }
        />
      </PluginSlot>
    ) : null,
  );
}

export function PluginRunBadges({ run }: { run: RunRecord }) {
  return useActivePlugins().map(({ id, RunBadges }) =>
    RunBadges ? (
      <PluginSlot key={id} id={id}>
        <RunBadges run={run} />
      </PluginSlot>
    ) : null,
  );
}

export function PluginRunMenuItems({ run }: { run: RunRecord }) {
  return useActivePlugins().map(({ id, RunMenuItems }) =>
    RunMenuItems ? (
      <PluginSlot key={id} id={id}>
        <RunMenuItems run={run} />
      </PluginSlot>
    ) : null,
  );
}

export function selectedPlugins(ids: readonly string[] | undefined, silent: boolean) {
  return !silent && ids && ids.length > 0 ? [...ids] : undefined;
}
