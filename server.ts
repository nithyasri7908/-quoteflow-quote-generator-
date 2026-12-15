import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import {
  checkDatabaseHealth,
  fetchAndSaveRandomQuote,
  getQuoteHistory,
  getQuoteStats,
  initDatabase,
  resolveDatabasePath,
} from './src/server/quoteService.ts';

const PORT = Number(process.env.PORT || 3000);
const FRIENDLY_FETCH_ERROR = 'Unable to fetch a new quote right now. Please try again.';

async function startServer() {
  const app = express();
  const dbPath = resolveDatabasePath();
  const db = initDatabase(dbPath);

  app.set('trust proxy', 1);
  app.use(express.json());

  // Optional CORS headers when ALLOWED_ORIGIN is explicitly configured
  const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use('/api', (req, res, next) => {
    const requestOrigin = req.headers.origin;
    if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const connected = checkDatabaseHealth(db);
    res.status(connected ? 200 : 503).json({
      status: connected ? 'ok' : 'error',
      database: connected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/quote/random', async (_req, res) => {
    try {
      const result = await fetchAndSaveRandomQuote(db);
      res.status(result.is_duplicate ? 200 : 201).json(result);
    } catch (err) {
      console.error('[QUOTEFLOW] Random quote fetch error:', err instanceof Error ? err.message : err);
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      res.status(isTimeout ? 504 : 502).json({
        error: FRIENDLY_FETCH_ERROR,
      });
    }
  });

  app.get('/api/quotes/history', (req, res) => {
    try {
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      const history = getQuoteHistory(db, search);
      res.status(200).json(history);
    } catch (err) {
      console.error('[QUOTEFLOW] History query error:', err instanceof Error ? err.message : err);
      res.status(500).json({
        error: 'Unable to load quote history right now. Please try again.',
      });
    }
  });

  app.get('/api/stats', (_req, res) => {
    try {
      const stats = getQuoteStats(db);
      res.status(200).json(stats);
    } catch (err) {
      console.error('[QUOTEFLOW] Stats query error:', err instanceof Error ? err.message : err);
      res.status(500).json({
        error: 'Unable to load quote statistics right now.',
      });
    }
  });

  // Serve Vite dev middleware in development or static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distPath)) {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QUOTEFLOW server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start QUOTEFLOW server:', err);
  process.exit(1);
});
