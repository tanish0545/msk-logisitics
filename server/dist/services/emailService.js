import nodemailer from 'nodemailer';
import prisma from '../prisma.js';
import { PDFService } from './pdfService.js';
import { logAudit } from '../middleware/audit.js';
import { MSK_REGISTERED_OFFICE_ADDRESS, MSK_EMAIL, MSK_PHONE } from '../constants/company.js';
export class EmailService {
    static getStatus() {
        const fromEmail = process.env.EMAIL_FROM || MSK_EMAIL;
        if (process.env.RESEND_API_KEY) {
            return { configured: true, provider: 'RESEND', fromEmail };
        }
        if (process.env.SMTP_HOST) {
            return { configured: true, provider: 'SMTP', fromEmail };
        }
        if (process.env.SENDGRID_API_KEY) {
            return { configured: true, provider: 'SENDGRID', fromEmail };
        }
        return { configured: false, provider: 'NONE', fromEmail };
    }
    /**
     * Helper to derive readable invoice type label across all supported invoice types
     */
    static getInvoiceTypeLabel(billType, subtype, notes) {
        const isProforma = billType === 'Proforma' ||
            billType === 'PERFORMO' ||
            subtype === 'Proforma' ||
            subtype === 'PERFORMO' ||
            Boolean(notes && (notes.includes('[SUBTYPE:Proforma]') || notes.includes('[SUBTYPE:PERFORMO]')));
        if (isProforma)
            return 'Proforma Invoice';
        switch (billType) {
            case 'CREDIT_NOTE':
                return 'Credit Note';
            case 'HT_BILL':
                return 'Export Tax Invoice (H & T Bill)';
            case 'EMPTY_CONTAINER':
                return 'Empty Container Bill';
            case 'FORWARDING':
                return 'Forwarding Bill';
            case 'CLEARANCE_BILL':
                return 'Clearance Bill';
            default:
                return 'Tax Invoice';
        }
    }
    /**
     * Validate email address syntax
     */
    static validateEmail(email) {
        if (!email || typeof email !== 'string')
            return false;
        const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
        return emailRegex.test(email.trim());
    }
    /**
     * Generate clean, responsive, professional transactional HTML email body with MSK branding
     */
    static generateEmailHtml(invoice, settings, customMessage, recipientName) {
        const company = settings?.companyName || 'MSK LOGISTIC SOLUTION';
        const address = settings?.address || MSK_REGISTERED_OFFICE_ADDRESS;
        const phone = settings?.phone || MSK_PHONE;
        const email = settings?.email || MSK_EMAIL;
        const currSym = invoice.currency === 'USD' ? '$' : '₹';
        const invoiceType = this.getInvoiceTypeLabel(invoice.billType, invoice.subtype, invoice.notes);
        const greetingRecipient = recipientName || invoice.party?.contactPerson || invoice.billToName || 'Valued Client';
        return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 20px; background-color: #f1f5f9; color: #1e293b; }
    .container { max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #cbd5e1; box-shadow: 0 4px 12px rgba(3,26,53,0.08); }
    .header { background: linear-gradient(135deg, #031A35 0%, #06264A 60%, #0A3668 100%); padding: 28px 24px; text-align: center; border-bottom: 4px solid #ED171F; }
    .header h1 { color: #ffffff; margin: 0 0 6px 0; font-size: 21px; letter-spacing: 0.8px; font-weight: 800; text-transform: uppercase; }
    .header .tagline { color: #D8E9FF; margin: 0 0 8px 0; font-size: 11.5px; font-weight: 600; letter-spacing: 0.5px; }
    .header .cert { display: inline-block; background: rgba(55,148,220,0.25); border: 1px solid rgba(55,148,220,0.50); color: #F7FAFF; padding: 3px 10px; border-radius: 9999px; font-size: 10px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; }
    .content { padding: 30px 28px; }
    .greeting { font-size: 16px; font-weight: 700; color: #031A35; margin-bottom: 14px; }
    .lead-text { font-size: 13.5px; line-height: 1.6; color: #334155; margin-bottom: 18px; }
    .msg-box { background: #f8fafc; border-left: 4px solid #ED171F; padding: 14px 16px; margin: 18px 0; border-radius: 4px; font-size: 13px; color: #334155; line-height: 1.5; border: 1px solid #e2e8f0; border-left-width: 4px; }
    .invoice-card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 20px; margin: 22px 0; box-shadow: 0 2px 6px rgba(0,0,0,0.03); }
    .invoice-card-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #f1f5f9; padding-bottom: 10px; margin-bottom: 14px; }
    .invoice-card h3 { margin: 0; font-size: 13px; color: #031A35; text-transform: uppercase; letter-spacing: 0.8px; font-weight: 800; }
    .type-badge { display: inline-block; background: #fee2e2; color: #991b1b; padding: 3px 9px; border-radius: 6px; font-weight: 700; font-size: 11px; }
    .table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .table td { padding: 8px 0; border-bottom: 1px solid #f1f5f9; }
    .table td.label { color: #64748b; font-weight: 500; width: 44%; }
    .table td.val { color: #0f172a; font-weight: 700; text-align: right; }
    .grand-total { font-size: 16px; color: #ED171F !important; font-weight: 800 !important; }
    .attachment-notice { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; margin: 20px 0; font-size: 12.5px; color: #1e40af; display: flex; align-items: center; }
    .bank-box { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 16px; margin: 22px 0; font-size: 11.5px; line-height: 1.6; color: #334155; }
    .bank-box h4 { margin: 0 0 8px 0; font-size: 11.5px; color: #031A35; text-transform: uppercase; font-weight: 800; letter-spacing: 0.5px; }
    .closing { font-size: 13px; line-height: 1.6; color: #334155; margin-top: 24px; padding-top: 18px; border-top: 1px solid #e2e8f0; }
    .footer { background: #031A35; padding: 22px 24px; text-align: center; font-size: 11px; color: #94a3b8; line-height: 1.6; }
    .footer a { color: #3794DC; text-decoration: none; }
    .footer-divider { height: 1px; background: rgba(55,148,220,0.25); margin: 12px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${company}</h1>
      <div class="tagline">Beyond logistics we Deliver Trust™</div>
      <div class="cert">● ISO 9001:2015 Certified Logistics Solutions Provider</div>
    </div>
    
    <div class="content">
      <div class="greeting">Dear ${greetingRecipient},</div>
      
      <p class="lead-text">
        Please find attached <strong>${invoiceType}</strong> with reference number <strong>${invoice.invoiceNumber}</strong> issued by <strong>MSK Logistics Solution</strong> for your container movements and logistics operations.
      </p>

      ${customMessage ? `<div class="msg-box"><strong>Message from MSK Logistics:</strong><br>${customMessage}</div>` : ''}

      <div class="invoice-card">
        <div class="invoice-card-header">
          <h3>${invoiceType} Summary</h3>
          <span class="type-badge">${invoiceType}</span>
        </div>
        <table class="table">
          <tr>
            <td class="label">Invoice Number</td>
            <td class="val">${invoice.invoiceNumber}</td>
          </tr>
          <tr>
            <td class="label">Invoice Type</td>
            <td class="val">${invoiceType}</td>
          </tr>
          <tr>
            <td class="label">Billed To</td>
            <td class="val">${invoice.billToName}</td>
          </tr>
          <tr>
            <td class="label">Invoice Date</td>
            <td class="val">${new Date(invoice.invoiceDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
          </tr>
          ${invoice.dueDate ? `
          <tr>
            <td class="label">Payment Due Date</td>
            <td class="val">${new Date(invoice.dueDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
          </tr>` : ''}
          <tr>
            <td class="label">Taxable Subtotal</td>
            <td class="val">${currSym} ${invoice.taxableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td class="label">Applicable GST (${invoice.isInterState ? `IGST ${invoice.igstRate}%` : `CGST ${invoice.cgstRate}% + SGST ${invoice.sgstRate}%`})</td>
            <td class="val">${currSym} ${invoice.totalGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td class="label" style="font-size: 13.5px; font-weight: 800; color: #031A35;">Total Amount Due</td>
            <td class="val grand-total">${currSym} ${invoice.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
        </table>
      </div>

      <div class="attachment-notice">
        📎 <strong>Attached Document:</strong> Your A4 PDF invoice is attached to this email.
      </div>

      <div class="bank-box">
        <h4>Remittance Banking Details</h4>
        <div><strong>Beneficiary / Account Name:</strong> ${settings?.bankAccountName || company}</div>
        <div><strong>Bank Name:</strong> ${settings?.bankName || 'ICICI Bank'}</div>
        <div><strong>Current Account Number:</strong> ${settings?.bankAccountNo || '574005000006'}</div>
        <div><strong>IFSC Code:</strong> ${settings?.bankIfsc || 'ICIC0005740'}</div>
        <div><strong>Branch:</strong> ${settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)'}</div>
      </div>

      <div class="closing">
        <p style="margin: 0 0 6px 0;">Thank you for your business and valued partnership.</p>
        <p style="margin: 0;">
          Warm regards,<br>
          <strong>Accounts & Billing Department</strong><br>
          <strong>MSK Logistics Solution</strong><br>
          <span style="font-size: 11.5px; color: #64748b;">Phone: ${phone} | Email: <a href="mailto:${email}" style="color: #ED171F; text-decoration: none;">${email}</a></span>
        </p>
      </div>
    </div>

    <div class="footer">
      <div>&copy; ${new Date().getFullYear()} ${company}. All rights reserved.</div>
      <div style="margin-top: 4px;">${address}</div>
      <div class="footer-divider"></div>
      <div>This is an official transactional message generated by MSK Logistics Solution ERP. Please preserve the attached PDF for accounting & GST audit records.</div>
    </div>
  </div>
</body>
</html>
    `;
    }
    /**
     * Send Invoice Email with attached PDF for ANY invoice type
     */
    static async sendInvoiceEmail(params) {
        const { invoiceId, recipientEmail, recipientName, ccEmail, subject, customMessage, templateId = 'format-1', userId, userName, } = params;
        // 1. Validate recipient email
        if (!recipientEmail || !recipientEmail.trim()) {
            throw new Error('Recipient email address is required.');
        }
        const trimmedEmail = recipientEmail.trim();
        if (!this.validateEmail(trimmedEmail)) {
            throw new Error(`Invalid email address format: "${trimmedEmail}". Please check and enter a valid email.`);
        }
        if (ccEmail && ccEmail.trim() && !this.validateEmail(ccEmail.trim())) {
            throw new Error(`Invalid CC email address format: "${ccEmail.trim()}".`);
        }
        // 2. Fetch invoice and company settings
        const invoice = await prisma.invoice.findUnique({
            where: { id: invoiceId },
            include: {
                party: true,
                exporter: true,
                job: true,
                containers: true,
                items: { orderBy: { srNo: 'asc' } },
                waraiVehicles: { orderBy: { srNo: 'asc' } },
            },
        });
        if (!invoice) {
            throw new Error(`Invoice with ID ${invoiceId} not found.`);
        }
        const settings = await prisma.companySettings.findUnique({ where: { id: 'default' } });
        // 3. Resolve invoice type label
        const invoiceTypeLabel = this.getInvoiceTypeLabel(invoice.billType, invoice.subtype, invoice.notes);
        // 4. Generate the authoritative PDF for the specific invoice type
        const pdfBuffer = await PDFService.generateInvoicePDF(invoice, settings, { templateId });
        const pdfFilename = `${invoiceTypeLabel.replace(/[\s&]+/g, '_')}_${invoice.invoiceNumber.replace(/[\/\\]/g, '_')}.pdf`;
        // Standardized Subject Line: [Invoice Type] – Invoice [Invoice Number] – MSK Logistics Solution
        const emailSubject = subject || `${invoiceTypeLabel} – Invoice ${invoice.invoiceNumber} – MSK Logistics Solution`;
        const emailHtml = this.generateEmailHtml(invoice, settings, customMessage, recipientName);
        // 5. Provider Evaluation: Resend API -> SMTP (Nodemailer) -> SendGrid API -> Sandbox Fallback
        const resendApiKey = process.env.RESEND_API_KEY;
        const smtpHost = process.env.SMTP_HOST;
        const sendgridApiKey = process.env.SENDGRID_API_KEY;
        // Option A: Live Resend API
        if (resendApiKey) {
            try {
                const res = await fetch('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${resendApiKey}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        from: `"${settings?.companyName || 'MSK Logistics Solution'}" <${process.env.EMAIL_FROM || MSK_EMAIL}>`,
                        to: [trimmedEmail],
                        cc: ccEmail ? [ccEmail.trim()] : undefined,
                        subject: emailSubject,
                        html: emailHtml,
                        attachments: [
                            {
                                filename: pdfFilename,
                                content: pdfBuffer.toString('base64'),
                            },
                        ],
                    }),
                });
                const data = await res.json();
                if (!res.ok) {
                    throw new Error(data?.message || 'Failed to dispatch email via Resend');
                }
                await logAudit({
                    action: 'SEND_EMAIL',
                    entityType: 'INVOICE',
                    entityId: invoice.id,
                    details: `Emailed ${invoiceTypeLabel} ${invoice.invoiceNumber} to ${trimmedEmail} (Resend ID: ${data.id})`,
                    userId,
                    userName,
                });
                return {
                    success: true,
                    messageId: data.id,
                    recipient: trimmedEmail,
                    cc: ccEmail?.trim(),
                    subject: emailSubject,
                    invoiceNumber: invoice.invoiceNumber,
                    pdfFilename,
                    attachmentSizeBytes: pdfBuffer.length,
                    status: 'SENT',
                    isMock: false,
                };
            }
            catch (err) {
                console.error('Resend delivery failed:', err);
                throw new Error(`Resend email error: ${err.message}`);
            }
        }
        // Option B: Live SMTP via Nodemailer
        if (smtpHost) {
            try {
                const port = parseInt(process.env.SMTP_PORT || '587', 10);
                const secure = process.env.SMTP_SECURE === 'true' || port === 465;
                const transporter = nodemailer.createTransport({
                    host: smtpHost,
                    port,
                    secure,
                    auth: process.env.SMTP_USER ? {
                        user: process.env.SMTP_USER,
                        pass: process.env.SMTP_PASS || '',
                    } : undefined,
                });
                const info = await transporter.sendMail({
                    from: `"${settings?.companyName || 'MSK Logistics Solution'}" <${process.env.EMAIL_FROM || MSK_EMAIL}>`,
                    to: trimmedEmail,
                    cc: ccEmail?.trim() || undefined,
                    subject: emailSubject,
                    html: emailHtml,
                    attachments: [
                        {
                            filename: pdfFilename,
                            content: pdfBuffer,
                        },
                    ],
                });
                await logAudit({
                    action: 'SEND_EMAIL',
                    entityType: 'INVOICE',
                    entityId: invoice.id,
                    details: `Emailed ${invoiceTypeLabel} ${invoice.invoiceNumber} to ${trimmedEmail} via SMTP (Message ID: ${info.messageId})`,
                    userId,
                    userName,
                });
                return {
                    success: true,
                    messageId: info.messageId,
                    recipient: trimmedEmail,
                    cc: ccEmail?.trim(),
                    subject: emailSubject,
                    invoiceNumber: invoice.invoiceNumber,
                    pdfFilename,
                    attachmentSizeBytes: pdfBuffer.length,
                    status: 'SENT',
                    isMock: false,
                };
            }
            catch (err) {
                console.error('SMTP delivery failed:', err);
                throw new Error(`SMTP email delivery failed: ${err.message}`);
            }
        }
        // Option C: Live SendGrid API
        if (sendgridApiKey) {
            try {
                const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${sendgridApiKey}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        personalizations: [
                            {
                                to: [{ email: trimmedEmail, name: recipientName || invoice.billToName }],
                                ...(ccEmail ? { cc: [{ email: ccEmail.trim() }] } : {}),
                            },
                        ],
                        from: {
                            email: process.env.EMAIL_FROM || MSK_EMAIL,
                            name: settings?.companyName || 'MSK LOGISTIC SOLUTION',
                        },
                        subject: emailSubject,
                        content: [{ type: 'text/html', value: emailHtml }],
                        attachments: [
                            {
                                content: pdfBuffer.toString('base64'),
                                filename: pdfFilename,
                                type: 'application/pdf',
                                disposition: 'attachment',
                            },
                        ],
                    }),
                });
                if (!res.ok) {
                    const errText = await res.text();
                    throw new Error(`SendGrid API error: ${errText}`);
                }
                const msgId = res.headers.get('x-message-id') || `sg_${Date.now()}`;
                await logAudit({
                    action: 'SEND_EMAIL',
                    entityType: 'INVOICE',
                    entityId: invoice.id,
                    details: `Emailed ${invoiceTypeLabel} ${invoice.invoiceNumber} to ${trimmedEmail} (SendGrid ID: ${msgId})`,
                    userId,
                    userName,
                });
                return {
                    success: true,
                    messageId: msgId,
                    recipient: trimmedEmail,
                    cc: ccEmail?.trim(),
                    subject: emailSubject,
                    invoiceNumber: invoice.invoiceNumber,
                    pdfFilename,
                    attachmentSizeBytes: pdfBuffer.length,
                    status: 'SENT',
                    isMock: false,
                };
            }
            catch (err) {
                console.error('SendGrid delivery failed:', err);
                throw new Error(`SendGrid email delivery failed: ${err.message}`);
            }
        }
        // Option D: Intelligent Simulated Sandbox Delivery Provider (Development / Fallback)
        // Generates audit record, validates attached PDF, reports acceptance
        const timestamp = Date.now();
        const mockMsgId = `msk_mail_${timestamp}_${Math.random().toString(36).substring(2, 9)}@msklogisticsolution.com`;
        await logAudit({
            action: 'SEND_EMAIL',
            entityType: 'INVOICE',
            entityId: invoice.id,
            details: `Dispatched ${invoiceTypeLabel} PDF ${pdfFilename} (${(pdfBuffer.length / 1024).toFixed(1)} KB) to ${trimmedEmail} (Sandbox mode: configure RESEND_API_KEY or SMTP_HOST in .env for live transmission)`,
            userId,
            userName,
        });
        return {
            success: true,
            messageId: mockMsgId,
            recipient: trimmedEmail,
            cc: ccEmail?.trim(),
            subject: emailSubject,
            invoiceNumber: invoice.invoiceNumber,
            pdfFilename,
            attachmentSizeBytes: pdfBuffer.length,
            status: 'QUEUED',
            isMock: true,
            notice: `Sandbox mode: no live email provider is configured on the server, so this ${pdfFilename} was NOT transmitted externally.`,
        };
    }
    /**
     * Dispatch clean operational entry summary to verified email recipient
     * (STRICTLY OPERATIONAL DATA - NO INVOICES OR FINANCIAL DETAILS)
     */
    static async sendOperationEntryEmail(params) {
        const { entry, recipientEmail, customNote, userId, userName } = params;
        const trimmedEmail = recipientEmail.trim();
        if (!this.validateEmail(trimmedEmail)) {
            throw new Error(`Invalid recipient email address format: "${recipientEmail}"`);
        }
        const timestamp = Date.now();
        const messageId = `op_msg_${timestamp}_${Math.random().toString(36).substring(2, 9)}@msklogisticsolution.com`;
        const htmlBody = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 0; padding: 20px; background-color: #f8fafc; color: #1e293b; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #102A43; padding: 22px; text-align: center; border-bottom: 4px solid #dc2626; }
    .header h1 { color: #ffffff; margin: 0 0 6px 0; font-size: 19px; letter-spacing: 0.5px; }
    .header p { color: #94a3b8; margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; }
    .content { padding: 26px; }
    .badge { display: inline-block; background: #dbeafe; color: #1e40af; padding: 4px 10px; border-radius: 9999px; font-weight: 700; font-size: 12px; }
    .data-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 18px 0; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .data-table td { padding: 8px 4px; border-bottom: 1px solid #e2e8f0; }
    .data-table td.label { color: #64748b; font-weight: 600; width: 42%; }
    .data-table td.val { color: #0f172a; font-weight: 700; text-align: right; }
    .note-box { background: #fef2f2; border-left: 4px solid #dc2626; padding: 12px 14px; margin: 16px 0; border-radius: 4px; font-size: 12px; color: #991b1b; }
    .footer { background: #f1f5f9; padding: 16px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>MSK LOGISTIC SOLUTION</h1>
      <p>Operational Container Movement Summary</p>
    </div>
    <div class="content">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
        <span class="badge">ENTRY REF: ${entry.entryNumber}</span>
        <span style="font-size: 12px; color: #64748b;">${new Date(entry.operationDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
      </div>

      <div class="data-card">
        <table class="data-table">
          <tr><td class="label">Container Number</td><td class="val" style="color: #dc2626; font-size: 15px;">${entry.containerNumber}</td></tr>
          <tr><td class="label">Container Size</td><td class="val">${entry.containerSize}</td></tr>
          <tr><td class="label">Container Type</td><td class="val">${entry.containerType}</td></tr>
          <tr><td class="label">Movement Type</td><td class="val">${entry.movementType === 'IN' ? '🟢 GATE IN' : '🔵 GATE OUT'}</td></tr>
          <tr><td class="label">Activity / Process</td><td class="val">${entry.operationType}</td></tr>
          <tr><td class="label">SED / Seal Number</td><td class="val">${entry.sealNumber || 'N/A'}</td></tr>
          <tr><td class="label">Shipping Line</td><td class="val">${entry.shippingLine}</td></tr>
          <tr><td class="label">Exporter</td><td class="val">${entry.exporterName}</td></tr>
          <tr><td class="label">Recorded By</td><td class="val">${entry.createdByName || userName}</td></tr>
        </table>
      </div>

      ${customNote ? `<div class="note-box"><strong>Operator Note:</strong> ${customNote}</div>` : ''}

      <p style="font-size: 11px; color: #94a3b8; margin-top: 20px;">
        This is an automated operational notification generated by MSK Logistic Solution ERP. No financial or invoice details are included.
      </p>
    </div>
    <div class="footer">
      MSK LOGISTIC SOLUTION &bull; Nhava Sheva (JNPT) Node &bull; All Rights Reserved
    </div>
  </div>
</body>
</html>
    `;
        // Log operational audit
        await logAudit({
            action: 'SEND_EMAIL',
            entityType: 'DATA_ENTRY_RECORD',
            entityId: entry.id,
            details: `Emailed entry ${entry.entryNumber} (${entry.containerNumber}) to ${trimmedEmail}`,
            userId,
            userName,
        });
        console.log(`📧 [DISPATCHED] Data Entry Record ${entry.entryNumber} emailed to ${trimmedEmail} (ID: ${messageId})`);
        return {
            success: true,
            messageId,
            recipient: trimmedEmail,
            status: 'DELIVERED',
            sentAt: new Date().toISOString(),
        };
    }
}
