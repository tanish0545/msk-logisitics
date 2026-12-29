import crypto from 'crypto';
import prisma, { sendControllerError } from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { invalidateDashboardCache } from './reportController.js';
const TEST_MARKER_REGEX = /\[TEST|QA[-_ ]?TEST|TEST[-_ ]?PAY|SANDBOX|\bDUMMY\b/i;
function evaluatePaymentTestEligibility(payment) {
    const reasons = [];
    const blockingReasons = [];
    if (payment?.isTestRecord) {
        reasons.push('Flagged as disposable test payment record');
    }
    const fieldsToScan = [
        payment?.party?.legalName,
        payment?.party?.tradeName,
        payment?.invoice?.billToName,
        payment?.invoice?.invoiceNumber,
        payment?.referenceNumber,
        payment?.notes,
    ]
        .filter(Boolean)
        .join(' ');
    if (TEST_MARKER_REGEX.test(fieldsToScan)) {
        reasons.push('Contains verified test marker ([TEST] / QA / SANDBOX)');
    }
    const isMarkedTest = reasons.length > 0;
    if (!isMarkedTest) {
        blockingReasons.push('Record belongs to live company accounting ledger (not a verified test record).');
    }
    const hasNonTestUtr = Boolean(payment?.referenceNumber && String(payment.referenceNumber).trim()) &&
        !TEST_MARKER_REGEX.test(String(payment.referenceNumber));
    if (!payment?.isTestRecord && hasNonTestUtr) {
        blockingReasons.push(`Bank/UTR reference "${payment.referenceNumber}" is recorded; reverse instead of permanent delete.`);
    }
    if (!payment?.isTestRecord && Number(payment?.tdsAmount || 0) > 0) {
        blockingReasons.push('Payment includes tax/TDS withholding deduction; reverse instead to preserve tax reconciliation trail.');
    }
    return {
        isEligibleTestRecord: isMarkedTest && blockingReasons.length === 0,
        reasons,
        blockingReasons,
    };
}
function recomputeInvoiceAfterPaymentDelta(invoice, deltaPaid, deltaTds) {
    const nextPaid = Math.max(0, Math.round((Number(invoice.paidAmount || 0) + deltaPaid) * 100) / 100);
    const nextTds = Math.max(0, Math.round((Number(invoice.tdsAmount || 0) + deltaTds) * 100) / 100);
    if (invoice.status === 'CANCELLED') {
        return {
            paidAmount: nextPaid,
            tdsAmount: nextTds,
            balanceAmount: 0,
            status: 'CANCELLED',
        };
    }
    const rawBalance = Math.max(0, Math.round((Number(invoice.grandTotal || 0) - nextPaid - nextTds) * 100) / 100);
    const nextBalance = rawBalance <= 0.01 ? 0 : rawBalance;
    const totalSettled = nextPaid + nextTds;
    let nextStatus = 'FINALIZED';
    if (nextBalance === 0 && Number(invoice.grandTotal || 0) > 0) {
        nextStatus = 'PAID';
    }
    else if (totalSettled > 0) {
        nextStatus = 'PARTIALLY_PAID';
    }
    return {
        paidAmount: nextPaid,
        tdsAmount: nextTds,
        balanceAmount: nextBalance,
        status: nextStatus,
    };
}
export class PaymentController {
    static async getAll(req, res) {
        try {
            const { partyId, invoiceId, batchId, status } = req.query;
            const where = {};
            if (partyId)
                where.partyId = String(partyId);
            if (invoiceId)
                where.invoiceId = String(invoiceId);
            if (batchId)
                where.batchId = String(batchId);
            if (status && status !== 'ALL') {
                where.status = String(status).toUpperCase();
            }
            const limit = req.query.limit ? Math.min(Math.max(Number(req.query.limit), 1), 500) : 250;
            const page = req.query.page ? Math.max(Number(req.query.page), 1) : 1;
            const skip = req.query.page ? (page - 1) * limit : undefined;
            const payments = await prisma.payment.findMany({
                where,
                take: limit,
                ...(skip !== undefined ? { skip } : {}),
                include: {
                    invoice: {
                        select: {
                            id: true,
                            invoiceNumber: true,
                            billType: true,
                            billToName: true,
                            grandTotal: true,
                            balanceAmount: true,
                            paidAmount: true,
                            tdsAmount: true,
                            currency: true,
                            status: true,
                        },
                    },
                    party: { select: { id: true, legalName: true, tradeName: true, gstin: true } },
                },
                orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
            });
            const enriched = payments.map((p) => {
                const eligibility = evaluatePaymentTestEligibility(p);
                return {
                    ...p,
                    isEligibleTestRecord: eligibility.isEligibleTestRecord,
                    deleteBlockReason: eligibility.blockingReasons[0] || null,
                };
            });
            return res.json(enriched);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process payment request. Please try again.');
        }
    }
    static async getById(req, res) {
        try {
            const id = String(req.params.id);
            const payment = await prisma.payment.findUnique({
                where: { id },
                include: {
                    invoice: {
                        select: {
                            id: true,
                            invoiceNumber: true,
                            invoiceDate: true,
                            billType: true,
                            billToName: true,
                            grandTotal: true,
                            paidAmount: true,
                            tdsAmount: true,
                            balanceAmount: true,
                            currency: true,
                            status: true,
                        },
                    },
                    party: { select: { id: true, legalName: true, tradeName: true, gstin: true } },
                },
            });
            if (!payment) {
                return res.status(404).json({ error: 'Payment record not found.' });
            }
            const batchPayments = payment.batchId
                ? await prisma.payment.findMany({
                    where: { batchId: payment.batchId },
                    include: {
                        invoice: { select: { id: true, invoiceNumber: true, grandTotal: true, balanceAmount: true } },
                    },
                    orderBy: { createdAt: 'asc' },
                })
                : [];
            const eligibility = evaluatePaymentTestEligibility(payment);
            return res.json({
                ...payment,
                batchPayments,
                canReverse: payment.status !== 'REVERSED',
                canPermanentDelete: eligibility.isEligibleTestRecord,
                eligibility,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process payment request. Please try again.');
        }
    }
    /**
     * Get comprehensive party-wise outstanding balances and invoice details
     */
    static async getPartyOutstanding(req, res) {
        try {
            const { partyId, status } = req.query;
            const invoiceWhere = {
                status: { not: 'CANCELLED' },
            };
            if (status && status !== 'ALL') {
                if (status === 'PENDING') {
                    invoiceWhere.status = { in: ['DRAFT', 'FINALIZED', 'SENT', 'OVERDUE'] };
                    invoiceWhere.balanceAmount = { gt: 0 };
                }
                else {
                    invoiceWhere.status = String(status);
                }
            }
            const parties = await prisma.party.findMany({
                where: partyId ? { id: String(partyId) } : {},
                include: {
                    invoices: {
                        where: invoiceWhere,
                        select: {
                            id: true,
                            invoiceNumber: true,
                            invoiceDate: true,
                            dueDate: true,
                            billType: true,
                            status: true,
                            currency: true,
                            grandTotal: true,
                            taxableAmount: true,
                            totalGst: true,
                            paidAmount: true,
                            tdsAmount: true,
                            balanceAmount: true,
                            containers: { select: { containerNumber: true, size: true, type: true } },
                        },
                        orderBy: { invoiceDate: 'desc' },
                    },
                    payments: {
                        where: { status: 'POSTED' },
                        select: {
                            id: true,
                            amount: true,
                            tdsAmount: true,
                            paymentDate: true,
                            paymentMode: true,
                            referenceNumber: true,
                            status: true,
                        },
                    },
                },
                orderBy: { legalName: 'asc' },
            });
            const partySummaries = parties.map((p) => {
                let totalInvoiced = 0;
                let totalCreditNotes = 0;
                let totalPaid = 0;
                let totalTds = 0;
                for (const inv of p.invoices) {
                    if (inv.billType === 'CREDIT_NOTE') {
                        totalCreditNotes += inv.grandTotal;
                    }
                    else {
                        totalInvoiced += inv.grandTotal;
                    }
                    totalPaid += inv.paidAmount;
                    totalTds += inv.tdsAmount || 0;
                }
                const netOutstanding = Math.max(0, totalInvoiced - totalCreditNotes - totalPaid - totalTds);
                return {
                    partyId: p.id,
                    legalName: p.legalName,
                    tradeName: p.tradeName,
                    gstin: p.gstin,
                    state: p.state,
                    totalInvoiced,
                    totalCreditNotes,
                    totalPaid,
                    totalTds,
                    netOutstanding,
                    invoiceCount: p.invoices.length,
                    invoices: p.invoices,
                };
            });
            partySummaries.sort((a, b) => b.netOutstanding - a.netOutstanding);
            return res.json(partySummaries);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process payment request. Please try again.');
        }
    }
    /**
     * Record Customer Payment: Supports single-invoice payment and multi-invoice allocations with TDS
     */
    static async record(req, res) {
        try {
            const { partyId: bodyPartyId, invoiceId, amount, tdsRate = 0, tdsAmount = 0, paymentDate, paymentMode = 'NEFT/RTGS', referenceNumber, notes, isTestRecord = false, allocations, // Array of { invoiceId: string, amount: number, tdsAmount?: number, tdsRate?: number }
             } = req.body;
            const pDate = paymentDate ? new Date(paymentDate) : new Date();
            if (isNaN(pDate.getTime())) {
                return res.status(400).json({ error: 'Invalid payment date.' });
            }
            const batchId = `PAY_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
            const cleanRef = referenceNumber ? String(referenceNumber).trim() : null;
            const cleanNotes = notes ? String(notes).trim() : '';
            // Case 1: Multi-Invoice Payment Allocation
            if (allocations && Array.isArray(allocations) && allocations.length > 0) {
                if (!bodyPartyId) {
                    return res.status(400).json({ error: 'Party ID is required for multi-invoice payment allocation.' });
                }
                const party = await prisma.party.findUnique({ where: { id: bodyPartyId } });
                if (!party)
                    return res.status(404).json({ error: 'Party not found.' });
                const results = await prisma.$transaction(async (tx) => {
                    const createdPayments = [];
                    for (const alloc of allocations) {
                        const allocAmt = Number(alloc.amount || 0);
                        const allocTds = Number(alloc.tdsAmount || 0);
                        const allocRate = Number(alloc.tdsRate !== undefined ? alloc.tdsRate : tdsRate);
                        if (allocAmt < 0 || allocTds < 0) {
                            throw new Error('Payment amount and TDS must not be negative.');
                        }
                        if (allocAmt <= 0 && allocTds <= 0)
                            continue;
                        const inv = await tx.invoice.findUnique({
                            where: { id: alloc.invoiceId },
                        });
                        if (!inv) {
                            throw new Error(`Invoice ID ${alloc.invoiceId} not found.`);
                        }
                        if (inv.status === 'CANCELLED') {
                            throw new Error(`Cannot record payment against voided/cancelled invoice ${inv.invoiceNumber}.`);
                        }
                        if (inv.partyId !== bodyPartyId) {
                            throw new Error(`Invoice ${inv.invoiceNumber} does not belong to party ${party.legalName}. Cross-party allocation is prohibited.`);
                        }
                        if (allocAmt + allocTds > Number(inv.balanceAmount || 0) + 0.01) {
                            throw new Error(`Allocation for ${inv.invoiceNumber} exceeds remaining balance (₹${inv.balanceAmount}).`);
                        }
                        const isTrackableRef = cleanRef && !/^(n\/?a|none|cash|-+|\.+)$/i.test(cleanRef);
                        if (isTrackableRef) {
                            const dup = await tx.payment.findFirst({
                                where: {
                                    invoiceId: inv.id,
                                    status: 'POSTED',
                                    referenceNumber: { equals: cleanRef, mode: 'insensitive' },
                                },
                                select: { id: true, amount: true },
                            });
                            if (dup) {
                                throw new Error(`Duplicate payment prevented: reference "${cleanRef}" is already posted on ${inv.invoiceNumber} (₹${dup.amount}).`);
                            }
                        }
                        const nextInvState = recomputeInvoiceAfterPaymentDelta(inv, allocAmt, allocTds);
                        const markedTest = Boolean(isTestRecord) ||
                            TEST_MARKER_REGEX.test(`${party.legalName} ${inv.billToName} ${cleanRef || ''} ${cleanNotes}`);
                        // Create individual payment record for the allocation
                        const payRecord = await tx.payment.create({
                            data: {
                                invoiceId: inv.id,
                                partyId: bodyPartyId,
                                amount: allocAmt,
                                tdsRate: allocRate,
                                tdsAmount: allocTds,
                                currency: inv.currency || 'INR',
                                paymentDate: pDate,
                                paymentMode,
                                referenceNumber: cleanRef,
                                batchId,
                                notes: cleanNotes ? `${cleanNotes} (Allocated to ${inv.invoiceNumber})` : `Allocated to ${inv.invoiceNumber}`,
                                recordedBy: req.user?.name || 'Authorized User',
                                status: 'POSTED',
                                isTestRecord: markedTest,
                            },
                        });
                        // Update invoice balances and status
                        await tx.invoice.update({
                            where: { id: inv.id },
                            data: nextInvState,
                        });
                        createdPayments.push(payRecord);
                    }
                    return createdPayments;
                }, {
                    maxWait: 10000,
                    timeout: 20000,
                });
                await logAudit({
                    action: 'PAYMENT_RECORDED',
                    entityType: 'PAYMENT',
                    entityId: batchId,
                    details: `Recorded batch payment of ${results.length} allocations for ${party.legalName}. Ref: ${cleanRef || 'N/A'}`,
                    req,
                });
                invalidateDashboardCache();
                return res.status(201).json({
                    batchId,
                    count: results.length,
                    payments: results,
                });
            }
            // Case 2: Single Invoice Payment
            if (!invoiceId || amount === undefined) {
                return res.status(400).json({ error: 'Invoice ID and payment amount are required.' });
            }
            const invoice = await prisma.invoice.findUnique({
                where: { id: invoiceId },
                include: { party: true },
            });
            if (!invoice)
                return res.status(404).json({ error: 'Invoice not found.' });
            if (invoice.status === 'CANCELLED') {
                return res.status(400).json({ error: `Cannot record payment against voided/cancelled invoice ${invoice.invoiceNumber}.` });
            }
            const payAmount = Number(amount);
            const payTds = Number(tdsAmount || 0);
            const payTdsRate = Number(tdsRate || 0);
            if (payAmount < 0 || payTds < 0 || (payAmount <= 0 && payTds <= 0)) {
                return res.status(400).json({ error: 'Payment amount or TDS must be greater than zero.' });
            }
            if (payAmount + payTds > Number(invoice.balanceAmount || 0) + 0.01) {
                return res.status(400).json({
                    error: `Payment + TDS (₹${(payAmount + payTds).toFixed(2)}) exceeds outstanding invoice balance (₹${Number(invoice.balanceAmount || 0).toFixed(2)}).`,
                });
            }
            const isTrackableRef = cleanRef && !/^(n\/?a|none|cash|-+|\.+)$/i.test(cleanRef);
            if (isTrackableRef) {
                const dup = await prisma.payment.findFirst({
                    where: {
                        invoiceId,
                        status: 'POSTED',
                        referenceNumber: { equals: cleanRef, mode: 'insensitive' },
                    },
                    select: { id: true, amount: true },
                });
                if (dup) {
                    return res.status(409).json({
                        error: `Duplicate payment prevented: reference "${cleanRef}" is already posted on ${invoice.invoiceNumber} (₹${dup.amount}).`,
                    });
                }
            }
            const nextInvState = recomputeInvoiceAfterPaymentDelta(invoice, payAmount, payTds);
            const markedTest = Boolean(isTestRecord) ||
                TEST_MARKER_REGEX.test(`${invoice.party?.legalName || ''} ${invoice.billToName} ${cleanRef || ''} ${cleanNotes}`);
            const { payment } = await prisma.$transaction(async (tx) => {
                const paymentRecord = await tx.payment.create({
                    data: {
                        invoiceId,
                        partyId: invoice.partyId,
                        amount: payAmount,
                        tdsRate: payTdsRate,
                        tdsAmount: payTds,
                        currency: invoice.currency || 'INR',
                        paymentDate: pDate,
                        paymentMode,
                        referenceNumber: cleanRef,
                        batchId,
                        notes: cleanNotes || null,
                        recordedBy: req.user?.name || 'Authorized User',
                        status: 'POSTED',
                        isTestRecord: markedTest,
                    },
                });
                await tx.invoice.update({
                    where: { id: invoiceId },
                    data: nextInvState,
                });
                return { payment: paymentRecord };
            }, {
                maxWait: 10000,
                timeout: 20000,
            });
            const sym = invoice.currency === 'USD' ? '$' : '₹';
            const loc = invoice.currency === 'USD' ? 'en-US' : 'en-IN';
            await logAudit({
                action: 'PAYMENT_RECORDED',
                entityType: 'PAYMENT',
                entityId: payment.id,
                details: `Recorded ${sym}${payAmount.toLocaleString(loc)} payment (TDS: ${sym}${payTds}) for invoice ${invoice.invoiceNumber}. New balance: ${sym}${nextInvState.balanceAmount.toLocaleString(loc)}`,
                req,
            });
            invalidateDashboardCache();
            return res.status(201).json(payment);
        }
        catch (err) {
            console.error('Payment record error:', err);
            const msg = String(err?.message || '');
            const status = msg.includes('exceeds') || msg.includes('CANCELLED') || msg.includes('Duplicate') ? 400 : 500;
            return res.status(status).json({ error: err.message });
        }
    }
    /**
     * Edit safe payment metadata (date, mode, UTR/ref, notes) for POSTED payments (Admin only)
     */
    static async update(req, res) {
        try {
            const id = String(req.params.id);
            const existing = await prisma.payment.findUnique({
                where: { id },
                include: { invoice: { select: { invoiceNumber: true } } },
            });
            if (!existing) {
                return res.status(404).json({ error: 'Payment record not found.' });
            }
            if (existing.status === 'REVERSED') {
                return res.status(400).json({ error: 'Reversed payments are locked and cannot be edited.' });
            }
            const { paymentDate, paymentMode, referenceNumber, notes } = req.body || {};
            const nextDate = paymentDate ? new Date(paymentDate) : existing.paymentDate;
            if (isNaN(nextDate.getTime())) {
                return res.status(400).json({ error: 'Invalid payment date provided.' });
            }
            const nextRef = referenceNumber !== undefined ? (String(referenceNumber).trim() || null) : existing.referenceNumber;
            const nextMode = paymentMode !== undefined && String(paymentMode).trim() ? String(paymentMode).trim() : existing.paymentMode;
            const nextNotes = notes !== undefined ? (String(notes).trim() || null) : existing.notes;
            const updated = await prisma.payment.update({
                where: { id },
                data: {
                    paymentDate: nextDate,
                    paymentMode: nextMode,
                    referenceNumber: nextRef,
                    notes: nextNotes,
                },
                include: {
                    invoice: { select: { id: true, invoiceNumber: true, grandTotal: true, balanceAmount: true, paidAmount: true, tdsAmount: true, currency: true, status: true } },
                    party: { select: { id: true, legalName: true, gstin: true } },
                },
            });
            await logAudit({
                action: 'UPDATE',
                entityType: 'PAYMENT',
                entityId: id,
                details: `Updated metadata on payment ${existing.referenceNumber || id} (Invoice ${existing.invoice?.invoiceNumber || existing.invoiceId})`,
                oldValues: {
                    paymentDate: existing.paymentDate,
                    paymentMode: existing.paymentMode,
                    referenceNumber: existing.referenceNumber,
                    notes: existing.notes,
                },
                newValues: {
                    paymentDate: updated.paymentDate,
                    paymentMode: updated.paymentMode,
                    referenceNumber: updated.referenceNumber,
                    notes: updated.notes,
                },
                req,
            });
            invalidateDashboardCache();
            return res.json(updated);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process payment request. Please try again.');
        }
    }
    /**
     * Atomically reverse/void a POSTED payment allocation, restoring invoice & party outstanding balances (Admin only)
     */
    static async reverse(req, res) {
        try {
            const id = String(req.params.id);
            const reason = String(req.body?.reason || '').trim();
            if (reason.length < 3) {
                return res.status(400).json({ error: 'A reversal reason (at least 3 characters) is mandatory.' });
            }
            const result = await prisma.$transaction(async (tx) => {
                const payment = await tx.payment.findUnique({
                    where: { id },
                    include: {
                        invoice: true,
                        party: { select: { id: true, legalName: true } },
                    },
                });
                if (!payment) {
                    const e = new Error('Payment record not found.');
                    e.statusCode = 404;
                    throw e;
                }
                if (payment.status === 'REVERSED') {
                    const e = new Error('This payment has already been reversed and cannot be reversed twice.');
                    e.statusCode = 400;
                    throw e;
                }
                const nextInvState = recomputeInvoiceAfterPaymentDelta(payment.invoice, -Number(payment.amount || 0), -Number(payment.tdsAmount || 0));
                const reversedBy = req.user?.name || req.user?.email || 'Admin';
                const updatedPayment = await tx.payment.update({
                    where: { id },
                    data: {
                        status: 'REVERSED',
                        reversedAt: new Date(),
                        reversedBy,
                        reversalReason: reason,
                    },
                });
                const updatedInvoice = await tx.invoice.update({
                    where: { id: payment.invoiceId },
                    data: nextInvState,
                });
                return { payment, updatedPayment, updatedInvoice };
            }, {
                maxWait: 10000,
                timeout: 20000,
            });
            await logAudit({
                action: 'REVERSE',
                entityType: 'PAYMENT',
                entityId: id,
                details: `Reversed payment ₹${result.payment.amount} (TDS ₹${result.payment.tdsAmount || 0}) on invoice ${result.updatedInvoice.invoiceNumber}. Reason: ${reason}`,
                oldValues: {
                    paymentStatus: result.payment.status,
                    invoicePaidAmount: result.payment.invoice.paidAmount,
                    invoiceBalanceAmount: result.payment.invoice.balanceAmount,
                    invoiceStatus: result.payment.invoice.status,
                },
                newValues: {
                    paymentStatus: 'REVERSED',
                    reversalReason: reason,
                    invoicePaidAmount: result.updatedInvoice.paidAmount,
                    invoiceBalanceAmount: result.updatedInvoice.balanceAmount,
                    invoiceStatus: result.updatedInvoice.status,
                },
                req,
            });
            invalidateDashboardCache();
            return res.json({
                success: true,
                payment: result.updatedPayment,
                invoice: {
                    id: result.updatedInvoice.id,
                    invoiceNumber: result.updatedInvoice.invoiceNumber,
                    paidAmount: result.updatedInvoice.paidAmount,
                    tdsAmount: result.updatedInvoice.tdsAmount,
                    balanceAmount: result.updatedInvoice.balanceAmount,
                    status: result.updatedInvoice.status,
                },
                message: `Payment reversed cleanly and balance on ${result.updatedInvoice.invoiceNumber} restored to ₹${result.updatedInvoice.balanceAmount}.`,
            });
        }
        catch (err) {
            return res.status(err?.statusCode || 500).json({ error: err.message });
        }
    }
    /**
     * Guarded permanent deletion ONLY for verified disposable test payments (Admin only).
     * Blocks real accounting / bank-reconciled / TDS records with HTTP 409 and guides Admin to Reverse instead.
     */
    static async delete(req, res) {
        try {
            const id = String(req.params.id);
            const reason = String(req.body?.reason || '').trim();
            const confirmed = req.body?.confirmPermanentDelete === true;
            if (!confirmed) {
                return res.status(400).json({
                    error: 'Explicit confirmation (confirmPermanentDelete: true) is required before permanent deletion.',
                });
            }
            if (reason.length < 3) {
                return res.status(400).json({
                    error: 'A deletion reason (at least 3 characters) is required for the immutable audit trail.',
                });
            }
            const existing = await prisma.payment.findUnique({
                where: { id },
                include: {
                    invoice: true,
                    party: { select: { id: true, legalName: true, tradeName: true, gstin: true } },
                },
            });
            if (!existing) {
                return res.status(404).json({ error: 'Payment record not found.' });
            }
            const eligibility = evaluatePaymentTestEligibility(existing);
            if (!eligibility.isEligibleTestRecord) {
                return res.status(409).json({
                    error: `Permanent deletion blocked: ${eligibility.blockingReasons.join(' ')} Use Reverse / Void Payment instead so accounting history remains intact.`,
                    canReverse: existing.status !== 'REVERSED',
                    blockingReasons: eligibility.blockingReasons,
                });
            }
            const batchCount = existing.batchId
                ? await prisma.payment.count({ where: { batchId: existing.batchId } })
                : 1;
            const snapshot = {
                paymentId: existing.id,
                partyId: existing.partyId,
                partyName: existing.party?.legalName,
                invoiceId: existing.invoiceId,
                invoiceNumber: existing.invoice?.invoiceNumber,
                amount: existing.amount,
                tdsAmount: existing.tdsAmount,
                paymentDate: existing.paymentDate,
                paymentMode: existing.paymentMode,
                referenceNumber: existing.referenceNumber,
                batchId: existing.batchId,
                batchAllocationCount: batchCount,
                statusAtDeletion: existing.status,
                reason,
            };
            const reconciledInv = await prisma.$transaction(async (tx) => {
                let updatedInv = existing.invoice;
                if (existing.status === 'POSTED') {
                    const nextInvState = recomputeInvoiceAfterPaymentDelta(existing.invoice, -Number(existing.amount || 0), -Number(existing.tdsAmount || 0));
                    updatedInv = await tx.invoice.update({
                        where: { id: existing.invoiceId },
                        data: nextInvState,
                    });
                }
                await tx.payment.delete({ where: { id } });
                return updatedInv;
            }, {
                maxWait: 10000,
                timeout: 20000,
            });
            await logAudit({
                action: 'DELETE',
                entityType: 'PAYMENT',
                entityId: id,
                details: `Permanently deleted disposable test payment (${existing.referenceNumber || id}, ₹${existing.amount}) from invoice ${existing.invoice?.invoiceNumber}. Reason: ${reason}`,
                oldValues: snapshot,
                newValues: {
                    deleted: true,
                    reconciledInvoicePaid: reconciledInv.paidAmount,
                    reconciledInvoiceBalance: reconciledInv.balanceAmount,
                    reconciledInvoiceStatus: reconciledInv.status,
                },
                req,
            });
            invalidateDashboardCache();
            return res.json({
                success: true,
                deletedId: id,
                invoice: {
                    id: reconciledInv.id,
                    invoiceNumber: reconciledInv.invoiceNumber,
                    paidAmount: reconciledInv.paidAmount,
                    tdsAmount: reconciledInv.tdsAmount,
                    balanceAmount: reconciledInv.balanceAmount,
                    status: reconciledInv.status,
                },
                message: `Test payment permanently deleted and balance on ${reconciledInv.invoiceNumber} reconciled cleanly.`,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process payment request. Please try again.');
        }
    }
}
