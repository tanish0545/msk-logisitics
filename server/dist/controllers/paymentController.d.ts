import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare class PaymentController {
    static getAll(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    static getById(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    /**
     * Get comprehensive party-wise outstanding balances and invoice details
     */
    static getPartyOutstanding(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    /**
     * Record Customer Payment: Supports single-invoice payment and multi-invoice allocations with TDS
     */
    static record(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    /**
     * Edit safe payment metadata (date, mode, UTR/ref, notes) for POSTED payments (Admin only)
     */
    static update(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    /**
     * Atomically reverse/void a POSTED payment allocation, restoring invoice & party outstanding balances (Admin only)
     */
    static reverse(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
    /**
     * Guarded permanent deletion ONLY for verified disposable test payments (Admin only).
     * Blocks real accounting / bank-reconciled / TDS records with HTTP 409 and guides Admin to Reverse instead.
     */
    static delete(req: AuthRequest, res: Response): Promise<Response<any, Record<string, any>>>;
}
