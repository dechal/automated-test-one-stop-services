import type { RunRecord } from '@hub/shared';
import { type ComponentType, useCallback } from 'react';
import { useI18nStore } from '~/i18n/index.js';

export { api } from '~/api/client.js';
export { qProjects } from '~/api/queries.js';
export { confirmDialog } from '~/components/confirmDialog.js';
export { FormModal } from '~/components/FormModal.js';
export { toast } from '~/components/Toast.js';
export { formatRelative } from '~/utils/datetime.js';

export interface PluginRunTarget {
  tool: string;
  type: string;
  project: string;
}

export interface PluginRunOptionProps {
  target: PluginRunTarget;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

export interface HubClientPlugin {
  id: string;
  icon?: ComponentType<{ size?: number }>;
  SettingsPanel?: ComponentType;
  RunOption?: ComponentType<PluginRunOptionProps>;
  RunBadges?: ComponentType<{ run: RunRecord }>;
  RunMenuItems?: ComponentType<{ run: RunRecord }>;
}

export interface PluginMessages<K extends string> {
  en: Record<K, string>;
  th?: Partial<Record<K, string>>;
}

export function createPluginT<K extends string>(messages: PluginMessages<K>) {
  return function usePluginT(): (key: K) => string {
    const locale = useI18nStore((s) => s.locale);
    return useCallback(
      (key: K) => (locale === 'th' ? messages.th?.[key] : undefined) ?? messages.en[key] ?? key,
      [locale],
    );
  };
}
