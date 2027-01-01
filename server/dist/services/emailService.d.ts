export interface SendInvoiceEmailParams {
    invoiceId: string;
    recipientEmail: string;
    recipientName?: string;
    ccEmail?: string;
    subject?: string;
    customMessage?: string;
    templateId?: string;
    userId?: string;
    userName?: string;
}
export interface EmailSendResult {
    success: boolean;
    messageId: string;
    recipient: string;
    cc?: string;
    subject: string;
    invoiceNumber: string;
    pdfFilename: string;
    attachmentSizeBytes: number;
    status: 'SENT' | 'QUEUED' | 'DELIVERED' | 'FAILED';
    isMock: boolean;
    notice?: string;
    error?: string;
}
export declare class EmailService {
    static getStatus(): {
        configured: boolean;
        provider: 'RESEND' | 'SMTP' | 'SENDGRID' | 'NONE';
        fromEmail: string;
    };
    /**
     * Helper to derive readable invoice type label across all supported invoice types
     */
    static getInvoiceTypeLabel(billType?: string | null, subtype?: string | null, notes?: string | null): string;
    /**
     * Validate email address syntax
     */
    static validateEmail(email: string): boolean;
    /**
     * Generate clean, responsive, professional transactional HTML email body with MSK branding
     */
    static generateEmailHtml(invoice: any, settings: any, customMessage?: string, recipientName?: string): string;
    /**
     * Send Invoice Email with attached PDF for ANY invoice type
     */
    static sendInvoiceEmail(params: SendInvoiceEmailParams): Promise<EmailSendResult>;
    /**
     * Dispatch clean operational entry summary to verified email recipient
     * (STRICTLY OPERATIONAL DATA - NO INVOICES OR FINANCIAL DETAILS)
     */
    static sendOperationEntryEmail(params: {
        entry: any;
        recipientEmail: string;
        customNote?: string;
        userId: string;
        userName: string;
    }): Promise<{
        success: boolean;
        messageId: string;
        recipient: string;
        status: 'DELIVERED' | 'FAILED';
        sentAt: string;
    }>;
}
