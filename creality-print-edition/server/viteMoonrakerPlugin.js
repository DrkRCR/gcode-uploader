import { createMoonrakerBridge, DEFAULT_MOONRAKER_PORT } from './moonrakerBridge.js';

export function moonrakerBridgePlugin(options = {}) {
  const bridge = createMoonrakerBridge({
    moonrakerPort: options.moonrakerPort ?? DEFAULT_MOONRAKER_PORT,
    dashboardPort: options.dashboardPort ?? 5174,
    uploadsDir: options.uploadsDir,
  });

  function attach(server) {
    bridge.startMoonrakerServer();

    server.middlewares.use(async (req, res, next) => {
      const url = req.url || '/';
      const matches =
        url.startsWith('/api/bridge/') ||
        url.startsWith('/server/') ||
        url.startsWith('/printer/') ||
        url.startsWith('/machine/') ||
        url.startsWith('/access/') ||
        url.startsWith('/api/version') ||
        url.startsWith('/api/server') ||
        url.startsWith('/api/settings') ||
        url.startsWith('/api/printer') ||
        url.startsWith('/api/job') ||
        url.startsWith('/api/files');

      if (!matches) {
        next();
        return;
      }

      const handled = await bridge.handleRequest(req, res);
      if (!handled) {
        next();
      }
    });

    if (server.httpServer) {
      server.httpServer.on('upgrade', (req, socket, head) => {
        bridge.handleUpgrade(req, socket, head);
      });
      server.httpServer.on('close', () => {
        bridge.stopMoonrakerServer();
      });
    }
  }

  return {
    name: 'infinity-layers-moonraker-bridge',
    configureServer(server) {
      attach(server);
    },
    configurePreviewServer(server) {
      attach(server);
    },
  };
}
