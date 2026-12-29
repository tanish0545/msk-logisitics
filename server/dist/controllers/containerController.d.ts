import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare class ContainerController {
    static getAll(req: AuthRequest, res: Response): Promise<any>;
    static getById(req: AuthRequest, res: Response): Promise<any>;
    static calculateDates(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static create(req: AuthRequest, res: Response): Promise<any>;
    static update(req: AuthRequest, res: Response): Promise<any>;
    static delete(req: AuthRequest, res: Response): Promise<any>;
}
