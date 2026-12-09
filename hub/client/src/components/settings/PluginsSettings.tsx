import type { HubPluginInfo, HubPluginManifest } from '@hub/shared';
import {
  ActionIcon,
  Badge,
  Button,
  Divider,
  Group,
  Paper,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { TbAlertTriangle, TbPlug, TbRefresh, TbTrash } from 'react-icons/tb';
import { api } from '~/api/client.js';
import { qPlugins, queryRoots } from '~/api/queries.js';
import { confirmDialog } from '~/components/confirmDialog.js';
import { InlineAlert } from '~/components/InlineAlert.js';
import { toast } from '~/components/Toast.js';
import { useT } from '~/i18n/index.js';
import { PluginSlot, useActivePlugins } from '~/plugins/registry.js';
import type { HubUpdateState } from './useHubUpdate.js';

function PluginRow({ plugin, onRemoved }: { plugin: HubPluginInfo; onRemoved: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: [queryRoots.plugins] });
  const toggle = useMutation({
    mutationFn: () => api.put(`/api/plugins/${plugin.id}`, { enabled: !plugin.enabled }),
    onSuccess: refresh,
    onError: (err) => toast.error((err as Error).message),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/api/plugins/${plugin.id}`),
    onSuccess: () => {
      onRemoved();
      refresh();
    },
    onError: (err) => toast.error((err as Error).message),
  });
  return (
    <Group justify="space-between" wrap="nowrap" align="flex-start">
      <Stack gap={2} style={{ minWidth: 0 }}>
        <Group gap="xs">
          <Text fw={600} size="sm">
            {plugin.title}
          </Text>
          <Badge size="xs" variant="light" color="gray">
            {plugin.version}
          </Badge>
        </Group>
        {plugin.description && (
          <Text size="xs" c="dimmed">
            {plugin.description}
          </Text>
        )}
        {plugin.error && (
          <Text size="xs" c="red">
            {plugin.error}
          </Text>
        )}
      </Stack>
      <Group gap="xs" wrap="nowrap">
        <Switch
          size="xs"
          checked={plugin.enabled}
          disabled={toggle.isPending}
          onChange={() => toggle.mutate()}
          aria-label={t('plugins.enabled')}
        />
        <Tooltip label={t('plugins.uninstall')} withArrow>
          <ActionIcon
            variant="subtle"
            color="red"
            size="sm"
            aria-label={t('plugins.uninstall')}
            onClick={async () => {
              const ok = await confirmDialog({
                title: t('plugins.uninstall'),
                message: `${plugin.title} — ${t('plugins.uninstallConfirm')}`,
                confirmLabel: t('plugins.uninstall'),
                danger: true,
              });
              if (ok) remove.mutate();
            }}
          >
            <TbTrash size={14} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}

export function PluginsSettings({ isUpdating, updateStatus, runUpdate }: HubUpdateState) {
  const t = useT();
  const queryClient = useQueryClient();
  const plugins = useQuery(qPlugins()).data ?? [];
  const active = useActivePlugins();
  const [gitUrl, setGitUrl] = useState('');
  const [changed, setChanged] = useState(false);
  const install = useMutation({
    mutationFn: () => api.post<HubPluginManifest>('/api/plugins/install', { gitUrl }),
    onSuccess: (manifest) => {
      toast.success(t('plugins.installed').replace('{name}', manifest.title));
      setGitUrl('');
      setChanged(true);
      queryClient.invalidateQueries({ queryKey: [queryRoots.plugins] });
    },
    onError: (err) => toast.error((err as Error).message),
  });
  const needsRebuild = changed || plugins.some((p) => p.error);

  return (
    <Stack gap="lg">
      <Paper withBorder p="md" radius="md">
        <Stack gap="sm">
          <Group gap="xs">
            <TbPlug size={18} />
            <Title order={4}>{t('plugins.title')}</Title>
          </Group>
          <Text size="sm" c="dimmed">
            {t('plugins.desc')}
          </Text>
          {needsRebuild && (
            <InlineAlert
              icon={<TbAlertTriangle size={14} />}
              message={updateStatus ?? t('plugins.rebuildNeeded')}
              action={
                <Button
                  size="compact-xs"
                  variant="light"
                  leftSection={<TbRefresh size={12} />}
                  loading={isUpdating}
                  onClick={runUpdate}
                >
                  {t('plugins.rebuild')}
                </Button>
              }
            />
          )}
          {plugins.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('plugins.none')}
            </Text>
          ) : (
            <Stack gap="sm">
              {plugins.map((p) => (
                <PluginRow key={p.id} plugin={p} onRemoved={() => setChanged(true)} />
              ))}
            </Stack>
          )}
          <Divider />
          <Group gap="xs" align="flex-end">
            <TextInput
              style={{ flex: 1 }}
              label={t('plugins.installLabel')}
              placeholder="https://gitlab.com/group/my-plugin.git"
              value={gitUrl}
              onChange={(e) => setGitUrl(e.currentTarget.value)}
            />
            <Button
              loading={install.isPending}
              disabled={gitUrl.trim() === ''}
              onClick={() => install.mutate()}
            >
              {t('plugins.install')}
            </Button>
          </Group>
          <Text size="xs" c="dimmed">
            {t('plugins.trustHint')}
          </Text>
        </Stack>
      </Paper>
      {active.map(({ id, SettingsPanel }) =>
        SettingsPanel ? (
          <PluginSlot key={id} id={id}>
            <SettingsPanel />
          </PluginSlot>
        ) : null,
      )}
    </Stack>
  );
}
