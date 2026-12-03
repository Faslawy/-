import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PUBLIC_SUPABASE_URL = 'https://axhfjaytznwzbbvqlrjq.supabase.co';
const DEFAULT_PUBLIC_PUBLISHABLE_KEY = 'sb_publishable_UXhBA9usU-Uwxs2-EFNVSA_9mHqh_ua';

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'faslawy-web',
      timestamp: new Date().toISOString(),
    });
  });

  // Exposes only public Supabase URL and public Publishable Key (never service_role or secret keys).
  app.get('/api/public-config', (_req, res) => {
    const supabaseUrl =
      process.env.SUPABASE_URL?.trim() ||
      process.env.VITE_SUPABASE_URL?.trim() ||
      DEFAULT_PUBLIC_SUPABASE_URL;
    const supabasePublishableKey =
      process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
      DEFAULT_PUBLIC_PUBLISHABLE_KEY;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      supabaseUrl,
      supabasePublishableKey,
      projectRef: 'axhfjaytznwzbbvqlrjq',
      source:
        process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY
          ? 'env'
          : 'public_handoff',
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      // Express 4 syntax: '/{*splat}' is Express 5 only and never matches here.
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      console.warn('dist/ not found. Run "npm run build" before starting in production.');
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Faslawy server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
