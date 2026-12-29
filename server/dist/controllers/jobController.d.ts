import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare class JobController {
    /**
     * Preview next job number without allocating or incrementing
     */
    static getNextNumber(req: AuthRequest, res: Response): Promise<any>;
    static getAll(req: AuthRequest, res: Response): Promise<any>;
    static getById(req: AuthRequest, res: Response): Promise<any>;
    static create(req: AuthRequest, res: Response): Promise<any>;
    static update(req: AuthRequest, res: Response): Promise<any>;
    static delete(req: AuthRequest, res: Response): Promise<any>;
}
