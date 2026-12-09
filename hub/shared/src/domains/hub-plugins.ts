export const HUB_PLUGIN_MANIFEST = 'plugin.json';

export interface HubPluginManifest {
  id: string;
  title: string;
  version: string;
  description?: string;
}

export interface HubPluginInfo extends HubPluginManifest {
  enabled: boolean;
  hasServer: boolean;
  error?: string;
}

export interface HubPluginInstallInput {
  gitUrl: string;
}
