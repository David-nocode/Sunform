import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  calculateSolarSystem,
  TariffRangeError,
} from '../src/server/solarEngine.ts';
import type { CalculateRequest } from '../src/shared/solarTypes.ts';

function sendJson(res: ServerResponse, statusCode: number, data: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function parseJsonBody(
  req: IncomingMessage & { body?: unknown },
): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body);
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return null;
  return JSON.parse(raw);
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  let body: Partial<CalculateRequest> | null = null;
  try {
    body = (await parseJsonBody(req)) as Partial<CalculateRequest> | null;
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  if (!body || typeof body !== 'object') {
    sendJson(res, 400, { error: 'Invalid calculation payload.' });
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
    sendJson(res, 400, {
      error: 'Monthly electricity value must be a positive number.',
    });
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

    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof TariffRangeError) {
      sendJson(res, 400, { error: err.message });
      return;
    }
    sendJson(res, 500, { error: 'Internal calculation error.' });
  }
}
