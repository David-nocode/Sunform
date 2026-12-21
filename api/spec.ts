import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadParsedSpec } from '../src/server/solarSpecParser.ts';

function sendJson(res: ServerResponse, statusCode: number, data: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const parsedSpec = loadParsedSpec();
  sendJson(res, 200, parsedSpec);
}
