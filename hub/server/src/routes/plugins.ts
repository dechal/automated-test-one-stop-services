import type { HubPluginInstallInput } from '@hub/shared';
import type { FastifyInstance } from 'fastify';
import {
  installPlugin,
  listPlugins,
  setPluginEnabled,
  uninstallPlugin,
} from '../services/hub-plugins.js';

export default async function pluginRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/plugins', async () => listPlugins());

  app.put<{ Params: { id: string }; Body: { enabled: boolean } }>(
    '/api/plugins/:id',
    async (req, reply) => {
      if (!setPluginEnabled(req.params.id, req.body?.enabled === true)) {
        reply.status(404);
        return { code: 'PLUGIN_NOT_FOUND', message: 'Plugin is not installed' };
      }
      return { ok: true };
    },
  );

  app.post<{ Body: HubPluginInstallInput }>('/api/plugins/install', async (req, reply) => {
    try {
      return await installPlugin(String(req.body?.gitUrl ?? ''));
    } catch (err) {
      reply.status(400);
      return { code: 'PLUGIN_INSTALL_FAILED', message: (err as Error).message };
    }
  });

  app.delete<{ Params: { id: string } }>('/api/plugins/:id', async (req, reply) => {
    if (!uninstallPlugin(req.params.id)) {
      reply.status(404);
      return { code: 'PLUGIN_NOT_FOUND', message: 'Plugin is not installed' };
    }
    return { ok: true };
  });
}
