import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { loadParsedSpec } from './src/server/solarSpecParser.ts';
import {
  calculateSolarSystem,
  TariffRangeError,
} from './src/server/solarEngine.ts';
import type { CalculateRequest } from './src/shared/solarTypes.ts';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '256kb' }));

  // Pre-load and validate the backend .md technical specification
  const parsedSpec = loadParsedSpec();

  app.get('/api/spec', (_req, res) => {
    res.json(parsedSpec);
  });

  app.post('/api/calculate', (req, res) => {
    const body = req.body as Partial<CalculateRequest> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid calculation payload.' });
      return;
    }

    const buildingType = body.buildingType === 'store' ? 'store' : 'house';
    const regionId =
      body.regionId === 'kumasi' ||
      body.regionId === 'takoradi' ||
      body.regionId === 'tamale'
        ? body.regionId
        : 'accra';
    const inputMode = body.inputMode === 'kwh' ? 'kwh' : 'ghs';
    const monthlyValue = Number(body.monthlyValue);

    if (!Number.isFinite(monthlyValue) || monthlyValue <= 0) {
      res
        .status(400)
        .json({ error: 'Monthly electricity value must be a positive number.' });
      return;
    }

    try {
      const result = calculateSolarSystem({
        buildingType,
        regionId,
        inputMode,
        monthlyValue,
        hasAc: Boolean(body.hasAc),
        hasWaterPump: Boolean(body.hasWaterPump),
        hasInductiveHeavyLoad: Boolean(body.hasInductiveHeavyLoad),
        cableRunPreset:
          body.cableRunPreset === 'short' ||
          body.cableRunPreset === 'medium' ||
          body.cableRunPreset === 'long'
            ? body.cableRunPreset
            : undefined,
        customPricing: body.customPricing,
        customFxGhs: body.customFxGhs,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof TariffRangeError) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
