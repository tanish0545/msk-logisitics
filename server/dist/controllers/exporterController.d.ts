import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare class ExporterController {
    static getAll(req: AuthRequest, res: Response): Promise<any>;
    static create(req: AuthRequest, res: Response): Promise<any>;
    static update(req: AuthRequest, res: Response): Promise<any>;
    static archive(req: AuthRequest, res: Response): Promise<any>;
    static restore(req: AuthRequest, res: Response): Promise<any>;
    static delete(req: AuthRequest, res: Response): Promise<any>;
}
