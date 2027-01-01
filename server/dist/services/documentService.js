import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import prisma from '../prisma.js';
export class DocumentService {
    static get storageBaseDir() {
        const cwd = process.cwd();
        const isReadOnlyOrPackaged = Boolean(process.env.VERCEL) ||
            /\\programs\\|\\program files|app\.asar/i.test(cwd);
        return isReadOnlyOrPackaged
            ? path.resolve(os.tmpdir(), 'msk_storage/documents')
            : path.resolve(cwd, 'storage/documents');
    }
    /**
     * Ensure storage directory exists
     */
    static ensureStorageDir(subDir = '') {
        const fullPath = path.join(this.storageBaseDir, subDir);
        try {
            if (!fs.existsSync(fullPath)) {
                fs.mkdirSync(fullPath, { recursive: true });
            }
        }
        catch (e) {
            console.warn('[DocumentService] ensureStorageDir fallback:', e);
        }
        return fullPath;
    }
    /**
     * Save a generated invoice document with persistent DB metadata
     */
    static async saveInvoiceDocument(invoiceId, invoiceNumber, billType, pdfBuffer, metadata) {
        const safeInvNo = invoiceNumber.replace(/[\/\\]/g, '_');
        const year = new Date().getFullYear().toString();
        const subDir = path.join(year, billType.toLowerCase());
        const targetDir = this.ensureStorageDir(subDir);
        const fileName = `${safeInvNo}.pdf`;
        const fullFilePath = path.join(targetDir, fileName);
        // Compute SHA-256 Checksum
        const checksum = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
        // Write file to durable disk storage
        try {
            fs.writeFileSync(fullFilePath, pdfBuffer);
        }
        catch (fsErr) {
            console.warn('[DocumentService] Disk write warning in serverless:', fsErr);
        }
        // Collision-resistant storage key
        const storageKey = `invoices/${year}/${billType.toLowerCase()}/${safeInvNo}_${checksum.slice(0, 8)}`;
        // Upsert Document metadata in PostgreSQL
        const doc = await prisma.document.upsert({
            where: { storageKey },
            update: {
                fileName,
                filePath: fullFilePath,
                fileSize: pdfBuffer.length,
                checksum,
                mimeType: 'application/pdf',
                metadataJson: metadata ? JSON.stringify(metadata) : null,
                updatedAt: new Date(),
            },
            create: {
                entityType: 'INVOICE',
                entityId: invoiceId,
                documentType: 'INVOICE_PDF',
                fileName,
                filePath: fullFilePath,
                fileSize: pdfBuffer.length,
                mimeType: 'application/pdf',
                checksum,
                storageKey,
                metadataJson: metadata ? JSON.stringify(metadata) : null,
            },
        });
        // Also update invoice.pdfPath
        await prisma.invoice.update({
            where: { id: invoiceId },
            data: { pdfPath: fullFilePath },
        });
        return {
            documentId: doc.id,
            storageKey,
            filePath: fullFilePath,
            checksum,
        };
    }
    /**
     * Mark existing PDF Document rows for an invoice as superseded without deleting or altering the underlying files.
     */
    static async markInvoiceDocumentsSuperseded(invoiceId, info) {
        const existingDocs = await prisma.document.findMany({
            where: {
                entityType: 'INVOICE',
                entityId: invoiceId,
                documentType: 'INVOICE_PDF',
            },
            orderBy: { createdAt: 'asc' },
        });
        const nowIso = new Date().toISOString();
        let count = 0;
        for (const doc of existingDocs) {
            let meta = {};
            if (doc.metadataJson) {
                try {
                    const parsed = JSON.parse(doc.metadataJson);
                    if (parsed && typeof parsed === 'object')
                        meta = parsed;
                }
                catch {
                    meta = {};
                }
            }
            if (!meta.superseded) {
                meta.superseded = true;
                meta.supersededAt = nowIso;
                meta.supersededBy = info.correctedBy || 'Admin';
                meta.previousInvoiceNumber = info.previousInvoiceNumber;
                meta.replacementInvoiceNumber = info.replacementInvoiceNumber;
                meta.correctionReason = info.reason;
                meta.documentLabel = `Superseded (${info.previousInvoiceNumber})`;
                await prisma.document.update({
                    where: { id: doc.id },
                    data: {
                        metadataJson: JSON.stringify(meta),
                        updatedAt: new Date(),
                    },
                });
                count++;
            }
        }
        return count;
    }
    /**
     * List all archived PDF documents for an invoice (active + superseded historical snapshots).
     */
    static async listInvoiceDocuments(invoiceId) {
        const docs = await prisma.document.findMany({
            where: {
                entityType: 'INVOICE',
                entityId: invoiceId,
                documentType: 'INVOICE_PDF',
            },
            orderBy: { createdAt: 'desc' },
        });
        return docs.map((d) => {
            let metadata = {};
            if (d.metadataJson) {
                try {
                    const parsed = JSON.parse(d.metadataJson);
                    if (parsed && typeof parsed === 'object')
                        metadata = parsed;
                }
                catch {
                    metadata = {};
                }
            }
            return {
                id: d.id,
                fileName: d.fileName,
                fileSize: d.fileSize || 0,
                checksum: d.checksum,
                createdAt: d.createdAt,
                superseded: Boolean(metadata.superseded),
                metadata,
                fileExists: Boolean(d.filePath && fs.existsSync(d.filePath)),
            };
        });
    }
    /**
     * Read a specific archived PDF document row by ID (scoped to invoiceId for safety).
     */
    static async getDocumentById(invoiceId, documentId) {
        const doc = await prisma.document.findFirst({
            where: {
                id: documentId,
                entityType: 'INVOICE',
                entityId: invoiceId,
            },
        });
        if (!doc || !doc.filePath || !fs.existsSync(doc.filePath))
            return null;
        let metadata = {};
        if (doc.metadataJson) {
            try {
                const parsed = JSON.parse(doc.metadataJson);
                if (parsed && typeof parsed === 'object')
                    metadata = parsed;
            }
            catch {
                metadata = {};
            }
        }
        return {
            buffer: fs.readFileSync(doc.filePath),
            fileName: doc.fileName,
            mimeType: doc.mimeType || 'application/pdf',
            metadata,
        };
    }
    /**
     * Retrieve document by invoiceId
     */
    static async getInvoiceDocument(invoiceId) {
        const doc = await prisma.document.findFirst({
            where: {
                entityType: 'INVOICE',
                entityId: invoiceId,
                documentType: 'INVOICE_PDF',
            },
            orderBy: { createdAt: 'desc' },
        });
        if (doc && fs.existsSync(doc.filePath)) {
            const buffer = fs.readFileSync(doc.filePath);
            // Validate checksum if present
            if (doc.checksum) {
                const currentChecksum = crypto.createHash('sha256').update(buffer).digest('hex');
                if (currentChecksum !== doc.checksum) {
                    console.warn(`[DocumentService] Checksum mismatch for document ${doc.id}`);
                }
            }
            return {
                buffer,
                fileName: doc.fileName,
                mimeType: doc.mimeType || 'application/pdf',
            };
        }
        return null;
    }
}
