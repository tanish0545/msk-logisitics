import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare function ensureDefaultHtChargesInDb(): Promise<void>;
export declare class ChargeController {
    static getAll(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static create(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static update(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static delete(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
}
