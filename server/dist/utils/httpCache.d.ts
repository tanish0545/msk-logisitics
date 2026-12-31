import type { Request, Response, NextFunction } from 'express';
/**
 * Zero-dependency gzip compression middleware for JSON/text/JS/CSS/SVG responses > 1 KB.
 * Skips already-compressed binary payloads (PDF, PNG, JPEG, ZIP, XLSX) and tiny responses.
 */
export declare function gzipMiddleware(req: Request, res: Response, next: NextFunction): void;
/**
 * Computes a weak SHA-1 ETag for JSON payloads and replies `304 Not Modified`
 * when the client's `If-None-Match` matches — zero response body bytes on unchanged data!
 */
export declare function sendJsonWithEtag(req: Request, res: Response, payload: any, cacheControl?: string): Response;
