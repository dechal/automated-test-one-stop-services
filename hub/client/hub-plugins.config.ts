import path from 'node:path';
import type { Plugin } from 'vite';

export function hubPluginAliases(clientDir: string): Record<string, string> {
  return { '@hub/plugin-client': path.resolve(clientDir, 'src/plugins/sdk.ts') };
}

export function hubPluginDeps(clientDir: string): Plugin {
  const pluginsDir = path.resolve(clientDir, '..', 'plugins') + path.sep;
  const anchor = path.resolve(clientDir, 'src/main.tsx');
  return {
    name: 'hub-plugin-deps',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || /^[./\0]/.test(source) || path.isAbsolute(source)) return null;
      if (!path.resolve(importer.split('?')[0] ?? importer).startsWith(pluginsDir)) return null;
      return this.resolve(source, anchor, { ...options, skipSelf: true });
    },
  };
}
