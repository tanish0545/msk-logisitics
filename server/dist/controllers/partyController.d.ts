import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare class PartyController {
    static getAll(req: AuthRequest, res: Response): Promise<any>;
    static getById(req: AuthRequest, res: Response): Promise<any>;
    static create(req: AuthRequest, res: Response): Promise<any>;
    static update(req: AuthRequest, res: Response): Promise<any>;
    static archive(req: AuthRequest, res: Response): Promise<any>;
    static restore(req: AuthRequest, res: Response): Promise<any>;
    static delete(req: AuthRequest, res: Response): Promise<any>;
    static getPartyRates(req: AuthRequest, res: Response): Promise<any>;
    static updatePartyRates(req: AuthRequest, res: Response): Promise<any>;
    static resolveRates(req: AuthRequest, res: Response): Promise<any>;
    static getCharges(req: AuthRequest, res: Response): Promise<any>;
    static saveCharge(req: AuthRequest, res: Response): Promise<any>;
    static deleteCharge(req: AuthRequest, res: Response): Promise<any>;
}
