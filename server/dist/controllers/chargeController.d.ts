import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare function normalizeChargeName(name?: unknown): string;
export declare function ensureDefaultHtChargesInDb(): Promise<{
    ensured: number;
}>;
export declare class ChargeController {
    static syncHtPresets(req: AuthRequest, res: Response): Promise<any>;
    static getAll(req: AuthRequest, res: Response): Promise<any>;
    static create(req: AuthRequest, res: Response): Promise<any>;
    static update(req: AuthRequest, res: Response): Promise<any>;
    static delete(req: AuthRequest, res: Response): Promise<any>;
}
