import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
export declare function invalidateTemplateConfigCache(): void;
/**
 * Lightweight, versioned, declarative per-bill-type document configuration endpoint.
 * Clients fetch ONLY the billType they need and revalidate via ETag / 304 Not Modified.
 * Never delivers executable code; never mutates historical issued invoices.
 */
export declare class TemplateController {
    static getActiveTemplate(req: AuthRequest, res: Response): Promise<any>;
}
