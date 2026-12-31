import crypto from 'crypto';
import zlib from 'zlib';
import type { Request, Response, NextFunction } from 'express';

/**
 * Zero-dependency gzip compression middleware for JSON/text/JS/CSS/SVG responses > 1 KB.
 * Skips already-compressed binary payloads (PDF, PNG, JPEG, ZIP, XLSX) and tiny responses.
 */
export function gzipMiddleware(req: Request, res: Response, next: NextFunction): void {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!acceptEncoding.includes('gzip') || req.method === 'HEAD') {
    next();
    return;
  }

  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    try {
      const jsonStr = JSON.stringify(body);
      const rawBuf = Buffer.from(jsonStr, 'utf8');
      if (rawBuf.length < 1024 || res.headersSent) {
        return origJson(body);
      }
      const gz = zlib.gzipSync(rawBuf, { level: 6 });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(gz.length));
      return res.send(gz);
    } catch {
      return origJson(body);
    }
  }) as any;

  next();
}

/**
 * Computes a weak SHA-1 ETag for JSON payloads and replies `304 Not Modified`
 * when the client's `If-None-Match` matches — zero response body bytes on unchanged data!
 */
export function sendJsonWithEtag(
  req: Request,
  res: Response,
  payload: any,
  cacheControl = 'private, max-age=0, must-revalidate'
): Response {
  const raw = JSON.stringify(payload);
  const hash = crypto.createHash('sha1').update(raw).digest('hex').slice(0, 20);
  const etag = `W/"${hash}"`;

  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept-Encoding, Authorization');

  const inm = String(req.headers['if-none-match'] || '').trim();
  if (inm && inm.split(',').map((s) => s.trim()).includes(etag)) {
    return res.status(304).end();
  }
  return res.json(payload);
}
