import prisma, { handleDatabaseError } from '../prisma.js';
import { sendJsonWithEtag } from '../utils/httpCache.js';
// High-speed in-memory cache + in-flight request coalescing for dashboard aggregates
let cachedDashboard = null;
let inFlightDashboardPromise = null;
const DASHBOARD_CACHE_TTL_MS = 30 * 1000; // 30 seconds (also invalidated immediately on writes)
export function invalidateDashboardCache() {
    cachedDashboard = null;
}
export class ReportController {
    static async getDashboardStats(req, res) {
        try {
            const nowMs = Date.now();
            if (cachedDashboard && cachedDashboard.expiresAt > nowMs) {
                return sendJsonWithEtag(req, res, cachedDashboard.data, 'private, max-age=15, must-revalidate');
            }
            if (inFlightDashboardPromise) {
                const payload = await inFlightDashboardPromise;
                return sendJsonWithEtag(req, res, payload, 'private, max-age=15, must-revalidate');
            }
            inFlightDashboardPromise = (async () => {
                const now = new Date();
                const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
                const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
                const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
                // Execute database queries in bounded batches (<= 8 per wave) to never saturate Neon pooler
                const [totalParties, activeJobs, totalContainers, validInvoiceAgg, thisMonthInvoiceAgg, pendingInvoicesCount, recentInvoices, recentJobs,] = await Promise.all([
                    prisma.party.count(),
                    prisma.job.count({ where: { status: 'ACTIVE' } }),
                    prisma.container.count(),
                    prisma.invoice.aggregate({
                        where: { status: { not: 'CANCELLED' } },
                        _sum: {
                            totalGst: true,
                            balanceAmount: true,
                        },
                    }),
                    prisma.invoice.aggregate({
                        where: {
                            status: { not: 'CANCELLED' },
                            invoiceDate: { gte: startOfMonth },
                        },
                        _sum: {
                            grandTotal: true,
                        },
                        _count: {
                            _all: true,
                        },
                    }),
                    prisma.invoice.count({
                        where: {
                            status: { not: 'CANCELLED' },
                            balanceAmount: { gt: 0 },
                        },
                    }),
                    prisma.invoice.findMany({
                        where: { status: { not: 'CANCELLED' } },
                        take: 8,
                        orderBy: { invoiceDate: 'desc' },
                        include: {
                            party: { select: { legalName: true, gstin: true } },
                            containers: { select: { containerNumber: true } },
                        },
                    }),
                    prisma.job.findMany({
                        take: 5,
                        orderBy: { createdAt: 'desc' },
                        include: {
                            party: { select: { legalName: true } },
                            exporter: { select: { name: true } },
                            _count: { select: { containers: true } },
                        },
                    }),
                ]);
                const [activeContainers, upcomingInvoices, sixMonthsInvoices, sevenDayContainers, outstandingInvoices, recentAuditLogs, thisMonthPaymentsAgg,] = await Promise.all([
                    prisma.container.findMany({
                        where: { status: { not: 'COMPLETED' } },
                        take: 6,
                        orderBy: { updatedAt: 'desc' },
                        include: {
                            party: { select: { legalName: true } },
                            job: { select: { jobNumber: true } },
                        },
                    }),
                    prisma.invoice.findMany({
                        where: {
                            status: { not: 'CANCELLED' },
                            dueDate: { not: null },
                            balanceAmount: { gt: 0 },
                        },
                        take: 5,
                        orderBy: { dueDate: 'asc' },
                        include: { party: { select: { legalName: true } } },
                    }),
                    prisma.invoice.findMany({
                        where: {
                            status: { not: 'CANCELLED' },
                            invoiceDate: { gte: sixMonthsAgo },
                        },
                        select: {
                            invoiceDate: true,
                            grandTotal: true,
                            totalGst: true,
                            billType: true,
                        },
                    }),
                    prisma.container.findMany({
                        where: { createdAt: { gte: sevenDaysAgo } },
                        select: { size: true, createdAt: true },
                    }),
                    prisma.invoice.findMany({
                        where: {
                            status: { not: 'CANCELLED' },
                            balanceAmount: { gt: 0 },
                        },
                        select: { balanceAmount: true, dueDate: true, invoiceDate: true },
                    }),
                    prisma.auditLog.findMany({
                        take: 6,
                        orderBy: { createdAt: 'desc' },
                        select: { id: true, action: true, entityType: true, details: true, userName: true, createdAt: true },
                    }),
                    prisma.payment.aggregate({
                        where: { status: 'POSTED', paymentDate: { gte: startOfMonth } },
                        _sum: { amount: true },
                    }),
                ]);
                const [allContainersMeta, containerStatusGroups, invoiceStatusGroups,] = await Promise.all([
                    // Single lightweight read replaces 7 separate container.count round-trips!
                    prisma.container.findMany({
                        select: { size: true, status: true, createdAt: true },
                    }),
                    prisma.container.groupBy({ by: ['status'], _count: { id: true } }),
                    prisma.invoice.groupBy({ by: ['status'], _count: { id: true } }),
                ]);
                let total40Count = 0;
                let today20Count = 0;
                let today40Count = 0;
                let month20Count = 0;
                let month40Count = 0;
                let active20Count = 0;
                let active40Count = 0;
                for (const c of allContainersMeta) {
                    const is40 = (c.size || '').includes('40');
                    const cTime = c.createdAt ? new Date(c.createdAt).getTime() : 0;
                    const isToday = cTime >= startOfToday.getTime();
                    const isMonth = cTime >= startOfMonth.getTime();
                    const isActive = c.status !== 'COMPLETED' && c.status !== 'CANCELLED';
                    if (is40)
                        total40Count++;
                    if (isToday) {
                        if (is40)
                            today40Count++;
                        else
                            today20Count++;
                    }
                    if (isMonth) {
                        if (is40)
                            month40Count++;
                        else
                            month20Count++;
                    }
                    if (isActive) {
                        if (is40)
                            active40Count++;
                        else
                            active20Count++;
                    }
                }
                const totalGstCollected = validInvoiceAgg._sum.totalGst || 0;
                const outstandingAmount = validInvoiceAgg._sum.balanceAmount || 0;
                const invoicesThisMonth = thisMonthInvoiceAgg._count._all || 0;
                const thisMonthBilling = thisMonthInvoiceAgg._sum.grandTotal || 0;
                // Calculate TEUs
                const total20Count = Math.max(0, totalContainers - total40Count);
                const totalTeus = total20Count * 1 + total40Count * 2;
                const todayTeus = today20Count * 1 + today40Count * 2;
                const thisMonthTeus = month20Count * 1 + month40Count * 2;
                const activeTeus = active20Count * 1 + active40Count * 2;
                // Group counts into fast hash maps
                const containerStatusCounts = {};
                for (const g of containerStatusGroups) {
                    containerStatusCounts[g.status] = g._count.id;
                }
                const invoiceStatusCounts = {};
                for (const g of invoiceStatusGroups) {
                    invoiceStatusCounts[g.status] = g._count.id;
                }
                // Monthly billing breakdown (Last 6 months)
                const monthlyTrend = [];
                for (let i = 5; i >= 0; i--) {
                    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                    const nextD = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
                    const monthLabel = d.toLocaleString('en-US', { month: 'short' });
                    const monthInvs = sixMonthsInvoices.filter((inv) => {
                        const invDate = new Date(inv.invoiceDate);
                        return invDate >= d && invDate < nextD;
                    });
                    monthlyTrend.push({
                        month: monthLabel,
                        billing: monthInvs.reduce((sum, inv) => sum + (inv.billType === 'CREDIT_NOTE' ? -inv.grandTotal : inv.grandTotal), 0),
                        gst: monthInvs.reduce((sum, inv) => sum + inv.totalGst, 0),
                        count: monthInvs.length,
                    });
                }
                const upcomingActivities = upcomingInvoices.map((inv) => ({
                    id: inv.id,
                    title: `Payment Due: ${inv.party.legalName}`,
                    date: inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-GB') : 'Immediate',
                    type: 'INVOICE_DUE',
                    badge: `₹${inv.balanceAmount.toLocaleString('en-IN')}`,
                    status: inv.status,
                }));
                // 7-Day TEU volume trend from actual container records
                const teuTrend = [];
                for (let i = 6; i >= 0; i--) {
                    const dStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
                    const dEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i + 1);
                    const dayLabel = dStart.toLocaleDateString('en-US', { weekday: 'short' });
                    const dateLabel = dStart.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
                    const dayContainers = sevenDayContainers.filter((c) => {
                        const dt = new Date(c.createdAt);
                        return dt >= dStart && dt < dEnd;
                    });
                    const dayTeus = dayContainers.reduce((s, c) => s + ((c.size || '').includes('40') ? 2 : 1), 0);
                    teuTrend.push({
                        day: dayLabel,
                        dateLabel,
                        teus: dayTeus,
                        count: dayContainers.length,
                    });
                }
                // Global Accounts Receivable aging buckets
                const agingBuckets = { current: 0, bucket30: 0, bucket60: 0, bucket90Plus: 0 };
                const todayMs = now.getTime();
                for (const inv of outstandingInvoices) {
                    const refDate = inv.dueDate ? new Date(inv.dueDate) : new Date(inv.invoiceDate);
                    const daysOverdue = Math.floor((todayMs - refDate.getTime()) / (1000 * 60 * 60 * 24));
                    const bal = Number(inv.balanceAmount || 0);
                    if (daysOverdue <= 0)
                        agingBuckets.current += bal;
                    else if (daysOverdue <= 30)
                        agingBuckets.bucket30 += bal;
                    else if (daysOverdue <= 60)
                        agingBuckets.bucket60 += bal;
                    else
                        agingBuckets.bucket90Plus += bal;
                }
                const recentActivities = recentAuditLogs.map((log) => ({
                    id: log.id,
                    action: log.action,
                    entityType: log.entityType,
                    details: log.details || `${log.action} ${log.entityType}`,
                    userName: log.userName || 'System',
                    createdAt: log.createdAt,
                }));
                const thisMonthCollections = thisMonthPaymentsAgg._sum.amount || 0;
                const totalActiveInvoices = Object.entries(invoiceStatusCounts)
                    .filter(([st]) => st !== 'CANCELLED')
                    .reduce((sum, [, c]) => sum + c, 0);
                const payload = {
                    totalParties,
                    activeJobs,
                    totalContainers,
                    totalActiveInvoices,
                    invoicesThisMonth,
                    thisMonthBilling,
                    thisMonthCollections,
                    totalGstCollected,
                    outstandingAmount,
                    pendingInvoicesCount,
                    totalTeus,
                    todayTeus,
                    thisMonthTeus,
                    activeTeus,
                    recentInvoices,
                    recentJobs,
                    activeContainers,
                    containerStatusCounts,
                    invoiceStatusCounts,
                    monthlyTrend,
                    teuTrend,
                    agingBuckets,
                    recentActivities,
                    upcomingActivities,
                };
                cachedDashboard = {
                    data: payload,
                    expiresAt: nowMs + DASHBOARD_CACHE_TTL_MS,
                };
                return payload;
            })();
            try {
                const payload = await inFlightDashboardPromise;
                return sendJsonWithEtag(req, res, payload, 'private, max-age=15, must-revalidate');
            }
            finally {
                inFlightDashboardPromise = null;
            }
        }
        catch (err) {
            inFlightDashboardPromise = null;
            if (handleDatabaseError(res, err))
                return;
            return res.status(500).json({ error: err.message });
        }
    }
    static async getPartyBillingReport(req, res) {
        try {
            const parties = await prisma.party.findMany({
                include: {
                    invoices: {
                        where: { status: { not: 'CANCELLED' } },
                        select: {
                            billType: true,
                            grandTotal: true,
                            taxableAmount: true,
                            totalGst: true,
                            paidAmount: true,
                            balanceAmount: true,
                        },
                    },
                    _count: { select: { containers: true, jobs: true } },
                },
            });
            const report = parties.map((p) => {
                const sign = (billType) => (billType === 'CREDIT_NOTE' ? -1 : 1);
                const totalBilled = p.invoices.reduce((sum, i) => sum + sign(i.billType) * i.grandTotal, 0);
                const taxable = p.invoices.reduce((sum, i) => sum + sign(i.billType) * i.taxableAmount, 0);
                const gst = p.invoices.reduce((sum, i) => sum + sign(i.billType) * i.totalGst, 0);
                const paid = p.invoices.reduce((sum, i) => sum + i.paidAmount, 0);
                const balance = p.invoices.reduce((sum, i) => sum + (i.billType === 'CREDIT_NOTE' ? 0 : i.balanceAmount), 0);
                return {
                    partyId: p.id,
                    legalName: p.legalName,
                    gstin: p.gstin,
                    state: p.state,
                    invoiceCount: p.invoices.length,
                    containerCount: p._count.containers,
                    jobCount: p._count.jobs,
                    taxableAmount: taxable,
                    gstAmount: gst,
                    totalBilled,
                    paidAmount: paid,
                    balanceAmount: balance,
                };
            });
            return res.json(report);
        }
        catch (err) {
            if (handleDatabaseError(res, err))
                return;
            return res.status(500).json({ error: err.message });
        }
    }
    static async getGstReport(req, res) {
        try {
            const invoices = await prisma.invoice.findMany({
                where: { status: { not: 'CANCELLED' } },
                include: {
                    party: { select: { legalName: true, gstin: true, state: true, stateCode: true } },
                },
                orderBy: { invoiceDate: 'desc' },
            });
            return res.json(invoices);
        }
        catch (err) {
            if (handleDatabaseError(res, err))
                return;
            return res.status(500).json({ error: err.message });
        }
    }
}
