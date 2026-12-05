import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
export declare class DataEntryController {
    /**
     * Reference data for dropdowns / autocompletes
     */
    static getReferenceData(_req: AuthRequest, res: Response): Promise<void>;
    /**
     * Connected operational context for daily reports:
     * Provides Customers (Parties), Exporters, Jobs, Containers, Invoices, and Active Operators
     */
    static getOperationalContext(_req: AuthRequest, res: Response): Promise<void>;
    /**
     * Generate next sequential daily report number: DOR-YYYY-XXXX
     */
    static getNextNumber(_req: AuthRequest, res: Response): Promise<void>;
    /**
     * Create a new Daily Operational Report / Data Entry Record
     */
    static create(req: AuthRequest, res: Response): Promise<void>;
    /**
     * List entries with shared access across Admin, Accounts, and Operator
     */
    static getAll(req: AuthRequest, res: Response): Promise<void>;
    /**
     * Retrieve single record by ID with parsed metadata
     */
    static getById(req: AuthRequest, res: Response): Promise<void>;
    /**
     * Update record with concurrency check and container synchronization
     */
    static update(req: AuthRequest, res: Response): Promise<void>;
    /**
     * Delete entry with validation and invoice-safety checks
     */
    static delete(req: AuthRequest, res: Response): Promise<void>;
    /**
     * Export authorized records to Excel (.xlsx) with multi-sheet support
     */
    static exportExcel(req: AuthRequest, res: Response): Promise<void>;
    /**
     * Export current unified Carting + Stuffing workspace payload OR filtered DB records to 1-page Excel (.xlsx)
     */
    static exportExcelPost(req: AuthRequest, res: Response): Promise<void>;
    /**
     * Export authorized records to CSV (Fallback)
     */
    static exportCsv(req: AuthRequest, res: Response): Promise<void>;
    /**
     * Send single entry operational summary by Email
     */
    static sendEmail(req: AuthRequest, res: Response): Promise<void>;
}
