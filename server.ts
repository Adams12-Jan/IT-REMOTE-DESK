import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createApiRouter } from './src/server/routes/api.ts';
import { initSocketServer } from './src/server/signaling/socket.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  // Baseline HTTP security headers (iframe-compatible for AI Studio preview)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'display-capture=(self)');

    const origin = req.headers.origin;
    const allowedOrigins = new Set([
      'https://virtual-remote-desk.firebaseapp.com',
      'https://virtual-remote-desk.web.app',
      'https://oval-quanta-t8gvj.firebaseapp.com',
      'https://oval-quanta-t8gvj.web.app',
      'https://remote-support-ten.vercel.app',
    ]);
    if (process.env.CORS_ALLOWED_ORIGINS) {
      for (const raw of process.env.CORS_ALLOWED_ORIGINS.split(',')) {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        try {
          allowedOrigins.add(new URL(trimmed).origin);
        } catch {
          // Ignore invalid origin entry
        }
      }
    }
    if (process.env.APP_URL) {
      try {
        allowedOrigins.add(new URL(process.env.APP_URL).origin);
      } catch {
        // Ignore invalid APP_URL
      }
    }
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.use('/api', createApiRouter());

  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Vetiva IT Remote Desk server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Vetiva IT Remote Desk server:', err);
  process.exit(1);
});
