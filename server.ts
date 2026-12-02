import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { getEnvConfig } from './backend/config/env.ts';
import { apiRouter } from './backend/routes/apiRoutes.ts';
import { currentBotClient } from './backend/services/currentBotClient.ts';
import { scanContextFiles } from './backend/services/contextService.ts';
import { panelDb } from './backend/db/database.ts';

async function startServer() {
  const app = express();
  const env = getEnvConfig();
  const coreUrl = process.env.CORE_INTERNAL_URL || env.currentBotUrl || 'http://127.0.0.1:8099';

  // In AI Studio preview container we must listen on port 3000; in standalone Docker deployment we also support BOT_PORT (8098)
  const primaryPort = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '1mb' }));

  // Initial context scan on boot
  scanContextFiles();

  // GET /health (Section 5.1, 10, 14, 16)
  app.get('/health', async (_req, res) => {
    const servicesHealth = await currentBotClient.getServicesHealth();
    const dbStatus = panelDb.getDatabaseStatus();

    res.status(200).json({
      status: 'UP',
      panel: {
        name: 'conecta-bot',
        version: '1.1.0',
        port: env.botPort,
        timezone: env.timezone,
        contextRoot: env.contextRoot,
        contextMode: 'READ_ONLY',
        sqlite: dbStatus,
      },
      currentBot: {
        configuredUrl: env.currentBotUrl,
        availability: servicesHealth.availability,
        origin: servicesHealth.origin,
        requestId: servicesHealth.requestId,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Mount all /api/* routes (Section 10)
  app.use('/api', apiRouter);

  // O painel é a entrada pública do serviço. Estas rotas preservam as funções
  // do núcleo incorporado (chat, anexos e callbacks internos) sem reimplementar
  // GLPI, AGY, Telegram, n8n, TASY ou LDAP no painel visual.
  const relayCoreRequest = async (req: express.Request, res: express.Response) => {
    try {
      const target = `${coreUrl}${req.originalUrl}`;
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(req.headers)) {
        if (!value || ['host', 'content-length', 'connection'].includes(key.toLowerCase())) continue;
        headers[key] = Array.isArray(value) ? value.join(',') : value;
      }

      const requestInit: RequestInit & { duplex?: 'half' } = {
        method: req.method,
        headers,
      };
      if (!['GET', 'HEAD'].includes(req.method)) {
        const contentType = String(req.headers['content-type'] || '');
        if (contentType.includes('application/json')) {
          requestInit.body = JSON.stringify(req.body || {});
          requestInit.headers = { ...headers, 'content-type': 'application/json' };
        } else {
          requestInit.body = req as unknown as BodyInit;
          requestInit.duplex = 'half';
        }
      }

      const upstream = await fetch(target, requestInit);
      const contentType = upstream.headers.get('content-type');
      if (contentType) res.setHeader('content-type', contentType);
      res.status(upstream.status).send(Buffer.from(await upstream.arrayBuffer()));
    } catch (error) {
      res.status(502).json({
        success: false,
        message: `Núcleo do bot indisponível: ${error instanceof Error ? error.message : 'erro de comunicação'}`,
      });
    }
  };

  app.all(['/api/chat', '/api/session', '/api/bot-status', '/api/intents', '/api/upload'], relayCoreRequest);
  app.all('/api/internal/*', relayCoreRequest);

  const corePublicPath = path.resolve(process.cwd(), 'core', 'public');
  const coreUploadsPath = path.resolve(process.cwd(), 'core', 'uploads');
  app.get(/^\/atendimento$/, (_req, res) => res.redirect('/atendimento/'));
  app.use('/atendimento', express.static(corePublicPath, { maxAge: 0, etag: false }));
  app.use('/uploads', express.static(coreUploadsPath, { maxAge: 0, etag: false }));

  const distPath = path.resolve(process.cwd(), 'dist');
  const isProdBuildPresent = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (!isProdBuildPresent) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(primaryPort, '0.0.0.0', () => {
    console.log(`[conecta-bot] Painel operacional iniciado em http://0.0.0.0:${primaryPort}`);
  });

  // Also bind to BOT_PORT (8098) if different from primaryPort and available, so curl http://127.0.0.1:8098/health works directly
  if (env.botPort !== primaryPort) {
    const secondaryServer = app.listen(env.botPort, '0.0.0.0', () => {
      console.log(`[conecta-bot] Espelho da porta do contrato ativo em http://0.0.0.0:${env.botPort}/health`);
    });
    secondaryServer.on('error', () => {
      // Ignore if 8098 is already bound
    });
  }
}

startServer();
