import 'dotenv/config';
import express from 'express';
import { createApiRouter } from './routes/api.ts';

export function createVercelExpressApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'display-capture=(self)');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const apiRouter = createApiRouter();
  app.use('/api', apiRouter);
  app.use('/', apiRouter);

  return app;
}

const app = createVercelExpressApp();
export default app;
