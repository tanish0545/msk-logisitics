import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare class PartyController {
    static getAll(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static getById(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static create(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static update(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static archive(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static restore(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static delete(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static getPartyRates(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static updatePartyRates(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static resolveRates(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static getCharges(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static saveCharge(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static deleteCharge(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
}
