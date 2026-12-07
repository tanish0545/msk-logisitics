import prisma from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { EmailService } from '../services/emailService.js';
import { ExcelExportService } from '../services/excelExportService.js';
// Pre-approved common shipping lines serving Nhava Sheva (JNPT)
const STANDARD_SHIPPING_LINES = [
    'MAERSK LINE',
    'MSC (MEDITERRANEAN SHIPPING CO)',
    'CMA CGM',
    'HAPAG-LLOYD',
    'ONE (OCEAN NETWORK EXPRESS)',
    'COSCO SHIPPING',
    'EVERGREEN MARINE',
    'YANG MING',
    'ZIM INTEGRATED SHIPPING',
    'WAN HAI LINES',
    'HYUNDAI MERCHANT MARINE (HMM)',
    'PIL (PACIFIC INTERNATIONAL LINES)',
    'KMTC (KOREA MARINE TRANSPORT)',
    'OOCL',
    'SAMUDERA SHIPPING',
    'EMIRATES SHIPPING LINE',
];
const CONTAINER_TYPES = ['DRY', 'REEFER', 'OPEN_TOP', 'FLAT_RACK', 'TANK', 'HC'];
const CONTAINER_SIZES = ['20 FT', '40 FT', '40 FT HC', '45 FT'];
const CARGO_TYPES = [
    'GENERAL CARGO',
    'AGRO / FOOD',
    'HAZ / CHEMICAL',
    'REEFER / PERISHABLE',
    'ODC / PROJECT',
    'MACHINERY / INDUSTRIAL',
    'TEXTILES / GARMENTS',
    'PHARMA',
];
const CFS_LOCATIONS = [
    'Dronagiri CFS (Nhava Sheva)',
    'CWC CFS (Dronagiri Node)',
    'JWR CFS (Nhava Sheva)',
    'Ameya CFS',
    'Punjab Conware CFS',
    'Speedy CFS',
    'Continental CFS',
    'Gateway Distriparks (GDL)',
    'Allcargo CFS',
    'Navkar Corporation CFS',
    'TG Terminals CFS',
];
export class DataEntryController {
    /**
     * Reference data for dropdowns / autocompletes
     */
    static async getReferenceData(_req, res) {
        try {
            const exporters = await prisma.exporter.findMany({
                select: { id: true, name: true },
                orderBy: { name: 'asc' },
            });
            res.json({
                containerSizes: CONTAINER_SIZES,
                containerTypes: CONTAINER_TYPES,
                cargoTypes: CARGO_TYPES,
                movementTypes: ['IN', 'OUT'],
                operationTypes: ['DAILY_REPORT', 'CARTING', 'STUFFING'],
                shippingLines: STANDARD_SHIPPING_LINES,
                exporters: exporters.map((e) => ({ id: e.id, name: e.name })),
                cfsLocations: CFS_LOCATIONS,
            });
        }
        catch (err) {
            console.error('Failed to get reference data:', err);
            res.status(500).json({ error: 'Unable to retrieve operational reference data.' });
        }
    }
    /**
     * Connected operational context for daily reports:
     * Provides Customers (Parties), Exporters, Jobs, Containers, Invoices, and Active Operators
     */
    static async getOperationalContext(_req, res) {
        try {
            const [parties, exporters, jobs, containers, invoices, users] = await Promise.all([
                prisma.party.findMany({
                    select: { id: true, legalName: true, tradeName: true, gstin: true, city: true, state: true },
                    orderBy: { legalName: 'asc' },
                    take: 300,
                }),
                prisma.exporter.findMany({
                    select: { id: true, name: true, iecCode: true, email: true, phone: true },
                    orderBy: { name: 'asc' },
                    take: 300,
                }),
                prisma.job.findMany({
                    select: {
                        id: true,
                        jobNumber: true,
                        partyId: true,
                        party: { select: { id: true, legalName: true, tradeName: true, gstin: true } },
                        shipmentRef: true,
                        bookingDetails: true,
                        port: true,
                        destination: true,
                        createdAt: true,
                    },
                    orderBy: { createdAt: 'desc' },
                    take: 300,
                }),
                prisma.container.findMany({
                    select: {
                        id: true,
                        containerNumber: true,
                        size: true,
                        type: true,
                        partyId: true,
                        jobId: true,
                    },
                    orderBy: { updatedAt: 'desc' },
                    take: 300,
                }),
                prisma.invoice.findMany({
                    select: {
                        id: true,
                        invoiceNumber: true,
                        partyId: true,
                        jobId: true,
                        billType: true,
                        grandTotal: true,
                        invoiceDate: true,
                    },
                    orderBy: { invoiceDate: 'desc' },
                    take: 200,
                }),
                prisma.user.findMany({
                    where: { active: true },
                    select: { id: true, name: true, email: true, role: true },
                    orderBy: { name: 'asc' },
                }),
            ]);
            res.json({
                parties,
                exporters,
                jobs,
                containers,
                invoices,
                users,
                shippingLines: STANDARD_SHIPPING_LINES,
                containerSizes: CONTAINER_SIZES,
                containerTypes: CONTAINER_TYPES,
                cargoTypes: CARGO_TYPES,
                cfsLocations: CFS_LOCATIONS,
            });
        }
        catch (err) {
            console.error('Failed to get operational context:', err);
            res.status(500).json({ error: 'Failed to retrieve operational context: ' + err.message });
        }
    }
    /**
     * Generate next sequential daily report number: DOR-YYYY-XXXX
     */
    static async getNextNumber(_req, res) {
        try {
            const year = new Date().getFullYear();
            const count = await prisma.dataEntryRecord.count({
                where: {
                    createdAt: {
                        gte: new Date(`${year}-01-01T00:00:00Z`),
                    },
                },
            });
            const nextNumber = `DOR-${year}-${String(count + 1).padStart(4, '0')}`;
            res.json({ nextNumber });
        }
        catch (err) {
            res.status(500).json({ error: 'Failed to get next number: ' + err.message });
        }
    }
    /**
     * Create a new Daily Operational Report / Data Entry Record
     */
    static async create(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { 
            // Daily Report Identification
            entryNumber: userEntryNumber, reportNumber, operationType = 'DAILY_REPORT', operationDate, status = 'ACTIVE', // ACTIVE, DRAFT, COMPLETED
            isDraft = false, 
            // 14 Operational Fields
            jobNumber, jobDate, jobId, partyId, customerName, operatorId, operatorName, shipment, location, cfsLocation, bookingNumber, doNumber, size, type, emptyInDate, cartingDate, stuffingDate, gateInDate, gateOutDate, invoiceCfs, mskInvoiceNo, containers = [], 
            // Configurable Field Labels (Points 1, 4, 12)
            field1Label = 'Serial Number / Daily Report', field4Label = 'Shipment, Location & CFS', field12Label = 'Gate Out', 
            // Legacy / Standard fields
            containerNumber, sealNumber, movementType = 'IN', shippingLine, cargoType, shippingBillNo, pkg, srNo, exporterName, exporterId, cartingPartyMode = 'select', stuffingPartyMode = 'select', cartingRows, stuffingRows, cartingDetails, stuffingDetails, remarks, } = req.body;
            // Normalize structured Carting & Stuffing arrays
            const normalizedCartingRows = Array.isArray(cartingRows) && cartingRows.length > 0
                ? cartingRows
                : (cartingDetails ? [cartingDetails] : []);
            const normalizedStuffingRows = Array.isArray(stuffingRows) && stuffingRows.length > 0
                ? stuffingRows
                : (stuffingDetails ? [stuffingDetails] : []);
            const primaryCarting = normalizedCartingRows[0] || {};
            const primaryStuffing = normalizedStuffingRows[0] || {};
            // Determine final entry number
            let finalEntryNumber = (reportNumber || userEntryNumber || '').trim();
            if (!finalEntryNumber) {
                const year = new Date().getFullYear();
                const count = await prisma.dataEntryRecord.count({
                    where: {
                        createdAt: {
                            gte: new Date(`${year}-01-01T00:00:00Z`),
                        },
                    },
                });
                finalEntryNumber = `DOR-${year}-${String(count + 1).padStart(4, '0')}`;
            }
            // Check if entry number is already taken
            const existingEntry = await prisma.dataEntryRecord.findUnique({
                where: { entryNumber: finalEntryNumber },
            });
            if (existingEntry) {
                finalEntryNumber = `${finalEntryNumber}-${Date.now().toString().slice(-4)}`;
            }
            // Multi-container normalization without invented placeholder values
            const rawContainers = Array.isArray(containers) && containers.length > 0
                ? containers
                : (normalizedStuffingRows.length > 0
                    ? normalizedStuffingRows.map((s, i) => ({
                        containerNumber: s.containerNumber || normalizedCartingRows[i]?.containerNumber || containerNumber || '',
                        size: size || '',
                        type: s.type || type || '',
                        cargoType: s.cargoType || cargoType || '',
                        sealNumber: s.sealNumber || sealNumber || '',
                        shippingBillNo: s.shippingBillNo || shippingBillNo || '',
                        shippingLine: s.shippingLine || shippingLine || '',
                        exporterName: s.exporterName || normalizedCartingRows[i]?.exporterName || exporterName || '',
                        emptyInDate: normalizedCartingRows[i]?.emptyInDate || emptyInDate || '',
                        cartingDate: normalizedCartingRows[i]?.cartingDate || cartingDate || '',
                        stuffingDate: normalizedCartingRows[i]?.stuffingDate || stuffingDate || '',
                        gateInDate: s.gateInDate || gateInDate || '',
                        gateOutDate: s.gateOutDate || gateOutDate || '',
                        bookingNumber: normalizedCartingRows[i]?.bookingNumber || bookingNumber || '',
                    }))
                    : [{
                            containerNumber: String(containerNumber || primaryCarting.containerNumber || primaryStuffing.containerNumber || '').trim().toUpperCase(),
                            size: size || '',
                            type: type || primaryStuffing.type || '',
                            cargoType: cargoType || primaryStuffing.cargoType || '',
                            sealNumber: String(sealNumber || primaryStuffing.sealNumber || '').trim(),
                            emptyInDate: emptyInDate || primaryCarting.emptyInDate || '',
                            cartingDate: cartingDate || primaryCarting.cartingDate || '',
                            stuffingDate: stuffingDate || primaryCarting.stuffingDate || '',
                            gateInDate: gateInDate || primaryStuffing.gateInDate || '',
                            gateOutDate: gateOutDate || primaryStuffing.gateOutDate || '',
                            doNumber: doNumber || '',
                            bookingNumber: bookingNumber || primaryCarting.bookingNumber || '',
                            cfsLocation: cfsLocation || location || '',
                            remarks: '',
                        }]);
            const normalizedContainers = rawContainers.map((c, i) => ({
                id: c.id || `c-${Date.now()}-${i + 1}`,
                containerNumber: String(c.containerNumber || '').trim().toUpperCase(),
                size: c.size || size || '',
                type: c.type || type || '',
                cargoType: c.cargoType || cargoType || '',
                sealNumber: String(c.sealNumber || '').trim(),
                shippingBillNo: c.shippingBillNo || shippingBillNo || '',
                shippingLine: c.shippingLine || shippingLine || '',
                emptyInDate: c.emptyInDate || emptyInDate || '',
                cartingDate: c.cartingDate || cartingDate || '',
                stuffingDate: c.stuffingDate || stuffingDate || '',
                gateInDate: c.gateInDate || gateInDate || '',
                gateOutDate: c.gateOutDate || gateOutDate || '',
                doNumber: c.doNumber || doNumber || '',
                bookingNumber: c.bookingNumber || bookingNumber || '',
                cfsLocation: c.cfsLocation || cfsLocation || location || '',
                remarks: c.remarks || '',
            }));
            const primaryContainer = normalizedContainers[0] || {};
            const cleanContainerNumber = primaryContainer.containerNumber || '';
            const cleanSealNumber = primaryContainer.sealNumber || '';
            const cleanShippingLine = String(primaryStuffing.shippingLine || shippingLine || '').trim().toUpperCase();
            const resolvedCustomerName = String(customerName || primaryCarting.customerOperations || primaryCarting.exporterName || exporterName || primaryStuffing.exporterName || '').trim();
            // Prevent accidental double-submission within 10 seconds for the same report & user
            const recentDuplicate = await prisma.dataEntryRecord.findFirst({
                where: {
                    entryNumber: finalEntryNumber,
                    createdById: req.user.id,
                    createdAt: {
                        gte: new Date(Date.now() - 10 * 1000),
                    },
                },
            });
            if (recentDuplicate) {
                res.status(409).json({
                    error: `Accidental double submission detected. Entry ${finalEntryNumber} was just recorded moments ago.`,
                    existingEntry: recentDuplicate,
                });
                return;
            }
            const resolvedJobNumber = jobNumber || primaryCarting.jobNumber || '';
            const resolvedPkg = pkg !== undefined ? pkg : (primaryCarting.pkg ?? '');
            const resolvedSrNo = srNo !== undefined ? srNo : (primaryCarting.srNo ?? '');
            // Build rich operational metadata JSON supporting unified Carting + Stuffing
            const operationalMeta = {
                reportNumber: finalEntryNumber,
                reportDate: operationDate || new Date().toISOString(),
                srNo: resolvedSrNo,
                jobNumber: resolvedJobNumber,
                jobDate: jobDate || '',
                jobId: jobId || null,
                partyId: partyId || null,
                customerName: resolvedCustomerName,
                exporterName: String(exporterName || primaryCarting.exporterName || primaryStuffing.exporterName || resolvedCustomerName || '').trim(),
                pkg: resolvedPkg,
                cargoType: cargoType || primaryStuffing.cargoType || '',
                shippingBillNo: shippingBillNo || primaryStuffing.shippingBillNo || '',
                cartingPartyMode,
                stuffingPartyMode,
                cartingRows: normalizedCartingRows,
                stuffingRows: normalizedStuffingRows,
                operatorId: operatorId || req.user.id,
                operatorName: operatorName || req.user.name || req.user.email,
                shipment: shipment || '',
                location: location || '',
                cfsLocation: cfsLocation || '',
                bookingNumber: bookingNumber || primaryCarting.bookingNumber || '',
                doNumber: doNumber || '',
                size: primaryContainer.size || '',
                type: primaryContainer.type || '',
                emptyInDate: emptyInDate || primaryCarting.emptyInDate || '',
                cartingDate: cartingDate || primaryCarting.cartingDate || '',
                stuffingDate: stuffingDate || primaryCarting.stuffingDate || '',
                gateInDate: gateInDate || primaryStuffing.gateInDate || '',
                gateOutDate: gateOutDate || primaryStuffing.gateOutDate || '',
                invoiceCfs: invoiceCfs || '',
                mskInvoiceNo: mskInvoiceNo || '',
                field1Label,
                field4Label,
                field12Label,
                containers: normalizedContainers,
                notes: typeof remarks === 'string' && !remarks.startsWith('{') ? remarks : '',
            };
            const parsedDate = operationDate ? new Date(operationDate) : new Date();
            const entryStatus = isDraft || status === 'DRAFT' ? 'DRAFT' : 'ACTIVE';
            // Create primary DataEntryRecord
            const record = await prisma.dataEntryRecord.create({
                data: {
                    entryNumber: finalEntryNumber,
                    operationType: operationType || 'DAILY_REPORT',
                    operationDate: isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
                    containerType: primaryContainer.type || '',
                    containerSize: primaryContainer.size || '',
                    containerNumber: cleanContainerNumber,
                    sealNumber: cleanSealNumber,
                    movementType: movementType || 'IN',
                    shippingLine: cleanShippingLine,
                    exporterName: operationalMeta.exporterName,
                    exporterId: exporterId || null,
                    remarks: JSON.stringify(operationalMeta),
                    status: entryStatus,
                    createdById: req.user.id,
                    createdByName: req.user.name || req.user.email,
                },
            });
            // Synchronize container operational checkpoints only when linked to an actual Party master
            try {
                const targetPartyId = partyId || primaryCarting.partyId || primaryStuffing.partyId || null;
                if (targetPartyId) {
                    for (const c of normalizedContainers) {
                        if (c.containerNumber && c.containerNumber.length >= 4) {
                            const contStatus = c.gateOutDate
                                ? 'LDD_OUT'
                                : (c.stuffingDate ? 'STUFFED' : (c.cartingDate ? 'CARTING' : 'GATE_IN'));
                            await prisma.container.upsert({
                                where: { containerNumber: c.containerNumber },
                                update: {
                                    size: c.size || undefined,
                                    type: c.type || undefined,
                                    partyId: targetPartyId,
                                    jobId: jobId || undefined,
                                    cartingDate: c.cartingDate ? new Date(c.cartingDate) : undefined,
                                    emptyGateInDate: c.emptyInDate ? new Date(c.emptyInDate) : undefined,
                                    stuffingDate: c.stuffingDate ? new Date(c.stuffingDate) : undefined,
                                    lddOutDate: c.gateOutDate ? new Date(c.gateOutDate) : undefined,
                                    status: contStatus,
                                },
                                create: {
                                    containerNumber: c.containerNumber,
                                    size: c.size || '40 FT',
                                    type: c.type || 'DRY',
                                    partyId: targetPartyId,
                                    jobId: jobId || undefined,
                                    cartingDate: c.cartingDate ? new Date(c.cartingDate) : undefined,
                                    emptyGateInDate: c.emptyInDate ? new Date(c.emptyInDate) : undefined,
                                    stuffingDate: c.stuffingDate ? new Date(c.stuffingDate) : undefined,
                                    lddOutDate: c.gateOutDate ? new Date(c.gateOutDate) : undefined,
                                    status: contStatus,
                                },
                            });
                        }
                    }
                }
            }
            catch (syncErr) {
                console.warn('Non-blocking container sync warning:', syncErr.message);
            }
            await logAudit({
                action: 'CREATE',
                entityType: 'DATA_ENTRY_RECORD',
                entityId: record.id,
                details: `Saved daily report ${record.entryNumber} (${entryStatus}) with ${normalizedContainers.length} container(s)`,
                userId: req.user.id,
                userName: req.user.name,
            });
            res.status(201).json({
                success: true,
                message: `Daily operational report ${record.entryNumber} saved successfully.`,
                record: {
                    ...record,
                    meta: operationalMeta,
                    containers: normalizedContainers,
                },
            });
        }
        catch (err) {
            console.error('Data entry creation error:', err);
            res.status(500).json({ error: 'Failed to save daily report: ' + err.message });
        }
    }
    /**
     * List entries with shared access across Admin, Accounts, and Operator
     */
    static async getAll(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { search, size, movement, operationType, shippingLine, startDate, endDate, partyId, operatorId, status, page = '1', limit = '50', } = req.query;
            const pageNum = Math.max(1, parseInt(page, 10) || 1);
            const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
            const skip = (pageNum - 1) * limitNum;
            const where = {};
            // Optional operator filter
            if (operatorId && typeof operatorId === 'string' && operatorId.trim()) {
                where.createdById = operatorId.trim();
            }
            // Optional status filter (e.g. DRAFT vs ACTIVE)
            if (status && typeof status === 'string' && status.trim()) {
                where.status = status.trim().toUpperCase();
            }
            if (search && typeof search === 'string' && search.trim()) {
                const query = search.trim();
                where.OR = [
                    { containerNumber: { contains: query, mode: 'insensitive' } },
                    { entryNumber: { contains: query, mode: 'insensitive' } },
                    { exporterName: { contains: query, mode: 'insensitive' } },
                    { shippingLine: { contains: query, mode: 'insensitive' } },
                    { sealNumber: { contains: query, mode: 'insensitive' } },
                    { remarks: { contains: query, mode: 'insensitive' } },
                ];
            }
            if (size && typeof size === 'string') {
                where.containerSize = size;
            }
            if (movement && typeof movement === 'string') {
                where.movementType = movement.toUpperCase();
            }
            if (operationType && typeof operationType === 'string') {
                where.operationType = operationType.toUpperCase();
            }
            if (shippingLine && typeof shippingLine === 'string') {
                where.shippingLine = { contains: shippingLine, mode: 'insensitive' };
            }
            if (startDate || endDate) {
                where.operationDate = {};
                if (startDate)
                    where.operationDate.gte = new Date(startDate);
                if (endDate)
                    where.operationDate.lte = new Date(endDate);
            }
            const [rawRecords, total] = await Promise.all([
                prisma.dataEntryRecord.findMany({
                    where,
                    skip,
                    take: limitNum,
                    orderBy: { operationDate: 'desc' },
                }),
                prisma.dataEntryRecord.count({ where }),
            ]);
            // Parse metadata for structured response
            const enrichedRecords = rawRecords.map((r) => {
                let meta = {};
                if (r.remarks) {
                    try {
                        if (r.remarks.startsWith('{'))
                            meta = JSON.parse(r.remarks);
                    }
                    catch { }
                }
                return {
                    ...r,
                    meta,
                    containers: meta.containers || [
                        {
                            containerNumber: r.containerNumber,
                            size: r.containerSize,
                            type: r.containerType,
                            sealNumber: r.sealNumber,
                        },
                    ],
                };
            });
            res.json({
                records: enrichedRecords,
                total,
                page: pageNum,
                limit: limitNum,
                totalPages: Math.ceil(total / limitNum),
            });
        }
        catch (err) {
            console.error('Failed to list data entries:', err);
            res.status(500).json({ error: 'Failed to retrieve data entry records.' });
        }
    }
    /**
     * Retrieve single record by ID with parsed metadata
     */
    static async getById(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { id } = req.params;
            const record = await prisma.dataEntryRecord.findUnique({
                where: { id },
            });
            if (!record) {
                res.status(404).json({ error: 'Entry record not found.' });
                return;
            }
            let meta = {};
            if (record.remarks) {
                try {
                    if (record.remarks.startsWith('{'))
                        meta = JSON.parse(record.remarks);
                }
                catch { }
            }
            res.json({
                ...record,
                meta,
                containers: meta.containers || [
                    {
                        containerNumber: record.containerNumber,
                        size: record.containerSize,
                        type: record.containerType,
                        sealNumber: record.sealNumber,
                    },
                ],
            });
        }
        catch (err) {
            console.error('Get entry error:', err);
            res.status(500).json({ error: 'Failed to fetch entry details.' });
        }
    }
    /**
     * Update record with concurrency check and container synchronization
     */
    static async update(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { id } = req.params;
            const existing = await prisma.dataEntryRecord.findUnique({ where: { id } });
            if (!existing) {
                res.status(404).json({ error: 'Record not found.' });
                return;
            }
            const { reportNumber, operationType, operationDate, status, jobNumber, jobDate, jobId, partyId, customerName, operatorId, operatorName, shipment, location, cfsLocation, bookingNumber, doNumber, size, type, emptyInDate, cartingDate, stuffingDate, gateInDate, gateOutDate, invoiceCfs, mskInvoiceNo, containers, cartingPartyMode, stuffingPartyMode, cartingRows, stuffingRows, remarks, version, } = req.body;
            if (version !== undefined && existing.version !== Number(version)) {
                res.status(409).json({
                    error: 'Concurrency conflict: This entry was modified by another action. Please reload to see latest data.',
                    currentVersion: existing.version,
                });
                return;
            }
            // Existing metadata parse
            let existingMeta = {};
            if (existing.remarks) {
                try {
                    if (existing.remarks.startsWith('{'))
                        existingMeta = JSON.parse(existing.remarks);
                }
                catch { }
            }
            const updatedContainers = Array.isArray(containers) && containers.length > 0
                ? containers
                : existingMeta.containers || [{
                        containerNumber: existing.containerNumber,
                        size: existing.containerSize,
                        type: existing.containerType,
                        sealNumber: existing.sealNumber,
                    }];
            const primaryContainer = updatedContainers[0] || {};
            const updatedMeta = {
                ...existingMeta,
                reportNumber: reportNumber || existingMeta.reportNumber || existing.entryNumber,
                reportDate: operationDate || existingMeta.reportDate || existing.operationDate,
                jobNumber: jobNumber !== undefined ? jobNumber : existingMeta.jobNumber,
                jobDate: jobDate !== undefined ? jobDate : existingMeta.jobDate,
                jobId: jobId !== undefined ? jobId : existingMeta.jobId,
                partyId: partyId !== undefined ? partyId : existingMeta.partyId,
                customerName: customerName || existingMeta.customerName || existing.exporterName,
                operatorId: operatorId || existingMeta.operatorId || req.user.id,
                operatorName: operatorName || existingMeta.operatorName || req.user.name,
                shipment: shipment !== undefined ? shipment : existingMeta.shipment,
                location: location !== undefined ? location : existingMeta.location,
                cfsLocation: cfsLocation !== undefined ? cfsLocation : existingMeta.cfsLocation,
                bookingNumber: bookingNumber !== undefined ? bookingNumber : existingMeta.bookingNumber,
                doNumber: doNumber !== undefined ? doNumber : existingMeta.doNumber,
                size: primaryContainer.size || size || existing.containerSize,
                type: primaryContainer.type || type || existing.containerType,
                emptyInDate: emptyInDate !== undefined ? emptyInDate : existingMeta.emptyInDate,
                cartingDate: cartingDate !== undefined ? cartingDate : existingMeta.cartingDate,
                stuffingDate: stuffingDate !== undefined ? stuffingDate : existingMeta.stuffingDate,
                gateInDate: gateInDate !== undefined ? gateInDate : existingMeta.gateInDate,
                gateOutDate: gateOutDate !== undefined ? gateOutDate : existingMeta.gateOutDate,
                invoiceCfs: invoiceCfs !== undefined ? invoiceCfs : existingMeta.invoiceCfs,
                mskInvoiceNo: mskInvoiceNo !== undefined ? mskInvoiceNo : existingMeta.mskInvoiceNo,
                cartingPartyMode: cartingPartyMode !== undefined ? cartingPartyMode : existingMeta.cartingPartyMode,
                stuffingPartyMode: stuffingPartyMode !== undefined ? stuffingPartyMode : existingMeta.stuffingPartyMode,
                cartingRows: Array.isArray(cartingRows) ? cartingRows : existingMeta.cartingRows,
                stuffingRows: Array.isArray(stuffingRows) ? stuffingRows : existingMeta.stuffingRows,
                containers: updatedContainers,
                notes: remarks !== undefined ? (remarks && !remarks.startsWith('{') ? remarks : '') : existingMeta.notes,
            };
            const updated = await prisma.dataEntryRecord.update({
                where: { id },
                data: {
                    operationType: operationType || existing.operationType,
                    operationDate: operationDate ? new Date(operationDate) : existing.operationDate,
                    containerType: primaryContainer.type || existing.containerType,
                    containerSize: primaryContainer.size || existing.containerSize,
                    containerNumber: primaryContainer.containerNumber || existing.containerNumber,
                    sealNumber: primaryContainer.sealNumber || existing.sealNumber,
                    exporterName: customerName || existing.exporterName,
                    status: status || existing.status,
                    remarks: JSON.stringify(updatedMeta),
                    version: { increment: 1 },
                    updatedById: req.user.id,
                    updatedByName: req.user.name || req.user.email,
                },
            });
            // Synchronize container operational checkpoints
            try {
                const targetPartyId = partyId || existingMeta.partyId;
                if (targetPartyId) {
                    for (const c of updatedContainers) {
                        if (c.containerNumber && c.containerNumber.length >= 4) {
                            const contStatus = c.gateOutDate
                                ? 'LDD_OUT'
                                : (c.stuffingDate ? 'STUFFED' : (c.cartingDate ? 'CARTING' : 'GATE_IN'));
                            await prisma.container.upsert({
                                where: { containerNumber: c.containerNumber },
                                update: {
                                    size: c.size,
                                    type: c.type,
                                    partyId: targetPartyId,
                                    jobId: jobId || existingMeta.jobId || undefined,
                                    cartingDate: c.cartingDate ? new Date(c.cartingDate) : undefined,
                                    emptyGateInDate: c.emptyInDate ? new Date(c.emptyInDate) : undefined,
                                    stuffingDate: c.stuffingDate ? new Date(c.stuffingDate) : undefined,
                                    lddOutDate: c.gateOutDate ? new Date(c.gateOutDate) : undefined,
                                    status: contStatus,
                                },
                                create: {
                                    containerNumber: c.containerNumber,
                                    size: c.size,
                                    type: c.type,
                                    partyId: targetPartyId,
                                    jobId: jobId || existingMeta.jobId || undefined,
                                    cartingDate: c.cartingDate ? new Date(c.cartingDate) : undefined,
                                    emptyGateInDate: c.emptyInDate ? new Date(c.emptyInDate) : undefined,
                                    stuffingDate: c.stuffingDate ? new Date(c.stuffingDate) : undefined,
                                    lddOutDate: c.gateOutDate ? new Date(c.gateOutDate) : undefined,
                                    status: contStatus,
                                },
                            });
                        }
                    }
                }
            }
            catch (syncErr) {
                console.warn('Container sync error:', syncErr.message);
            }
            await logAudit({
                action: 'UPDATE',
                entityType: 'DATA_ENTRY_RECORD',
                entityId: updated.id,
                details: `Updated daily report ${updated.entryNumber} (version ${updated.version})`,
                userId: req.user.id,
                userName: req.user.name,
            });
            res.json({
                success: true,
                message: `Daily report ${updated.entryNumber} updated successfully.`,
                record: {
                    ...updated,
                    meta: updatedMeta,
                    containers: updatedContainers,
                },
            });
        }
        catch (err) {
            console.error('Update entry error:', err);
            res.status(500).json({ error: 'Failed to update entry: ' + err.message });
        }
    }
    /**
     * Delete entry with validation and invoice-safety checks
     */
    static async delete(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { id } = req.params;
            const existing = await prisma.dataEntryRecord.findUnique({ where: { id } });
            if (!existing) {
                res.status(404).json({ error: 'Record not found.' });
                return;
            }
            // Prevent unsafe deletion if linked container is already used in an invoice
            const linkedContainer = await prisma.container.findUnique({
                where: { containerNumber: existing.containerNumber },
                include: { invoiceContainers: true },
            });
            if (linkedContainer && linkedContainer.invoiceContainers.length > 0) {
                res.status(400).json({
                    error: `Cannot delete entry: Container ${existing.containerNumber} is already referenced by ${linkedContainer.invoiceContainers.length} billing invoice(s).`,
                });
                return;
            }
            await prisma.dataEntryRecord.delete({ where: { id } });
            await logAudit({
                action: 'DELETE',
                entityType: 'DATA_ENTRY_RECORD',
                entityId: id,
                details: `Deleted entry ${existing.entryNumber} (${existing.containerNumber})`,
                userId: req.user.id,
                userName: req.user.name,
            });
            res.json({
                success: true,
                message: `Entry ${existing.entryNumber} has been safely deleted.`,
            });
        }
        catch (err) {
            console.error('Delete entry error:', err);
            res.status(500).json({ error: 'Failed to delete entry: ' + err.message });
        }
    }
    /**
     * Export authorized records to Excel (.xlsx) with multi-sheet support
     */
    static async exportExcel(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { search, startDate, endDate, partyId, operatorId, status } = req.query;
            const where = {};
            if (status && typeof status === 'string' && status.trim()) {
                where.status = status.trim().toUpperCase();
            }
            if (operatorId && typeof operatorId === 'string' && operatorId.trim()) {
                where.createdById = operatorId.trim();
            }
            if (startDate || endDate) {
                where.operationDate = {};
                if (startDate)
                    where.operationDate.gte = new Date(startDate);
                if (endDate)
                    where.operationDate.lte = new Date(endDate);
            }
            if (search && typeof search === 'string' && search.trim()) {
                const query = search.trim();
                where.OR = [
                    { containerNumber: { contains: query, mode: 'insensitive' } },
                    { entryNumber: { contains: query, mode: 'insensitive' } },
                    { exporterName: { contains: query, mode: 'insensitive' } },
                    { remarks: { contains: query, mode: 'insensitive' } },
                ];
            }
            let records = await prisma.dataEntryRecord.findMany({
                where,
                orderBy: { operationDate: 'desc' },
                take: 3000,
            });
            let partyName;
            if (partyId && typeof partyId === 'string' && partyId.trim()) {
                const cleanPartyId = partyId.trim();
                const p = await prisma.party.findUnique({ where: { id: cleanPartyId }, select: { legalName: true } });
                partyName = p?.legalName;
                records = records.filter((rec) => {
                    let meta = {};
                    try {
                        meta = rec.remarks && rec.remarks.startsWith('{') ? JSON.parse(rec.remarks) : {};
                    }
                    catch { }
                    if (meta.partyId && meta.partyId === cleanPartyId)
                        return true;
                    if (partyName) {
                        const targetName = partyName.toLowerCase();
                        const cName = String(meta.customerName || meta.cartingDetails?.customerOperations || rec.exporterName || '').toLowerCase();
                        if (cName && cName.includes(targetName))
                            return true;
                    }
                    return false;
                });
            }
            let operatorName;
            if (operatorId && typeof operatorId === 'string') {
                const u = await prisma.user.findUnique({ where: { id: operatorId }, select: { name: true, email: true } });
                operatorName = u?.name || u?.email;
            }
            await ExcelExportService.generateOperationalExcel(records, {
                startDate: startDate,
                endDate: endDate,
                customerId: partyId,
                customerName: partyName,
                operatorId: operatorId,
                operatorName,
                searchQuery: search,
            }, res);
            await logAudit({
                action: 'UPDATE',
                entityType: 'DATA_ENTRY_RECORD',
                entityId: 'BULK_EXCEL',
                details: `Exported ${records.length} operational daily records to single-sheet Excel (.xlsx)`,
                userId: req.user.id,
                userName: req.user.name,
            });
        }
        catch (err) {
            console.error('Failed to export Excel report:', err);
            res.status(500).json({ error: 'Failed to generate Excel report: ' + err.message });
        }
    }
    /**
     * Export current unified Carting + Stuffing workspace payload OR filtered DB records to 1-page Excel (.xlsx)
     */
    static async exportExcelPost(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { sessionData, filters = {} } = req.body || {};
            if (sessionData && (Array.isArray(sessionData.cartingRows) || Array.isArray(sessionData.stuffingRows))) {
                await ExcelExportService.generateOperationalExcel([], {
                    customerName: sessionData.partyName,
                    jobNumber: sessionData.jobNumber,
                    reportDate: sessionData.reportDate,
                }, res, sessionData);
                await logAudit({
                    action: 'UPDATE',
                    entityType: 'DATA_ENTRY_RECORD',
                    entityId: 'ONE_PAGE_EXCEL',
                    details: `Exported unified single-page Carting & Stuffing Excel (.xlsx) for ${sessionData.partyName || 'Operator session'}`,
                    userId: req.user.id,
                    userName: req.user.name,
                });
                return;
            }
            const records = await prisma.dataEntryRecord.findMany({
                orderBy: { operationDate: 'desc' },
                take: 200,
            });
            await ExcelExportService.generateOperationalExcel(records, filters, res);
        }
        catch (err) {
            console.error('One-page Excel POST export error:', err);
            res.status(500).json({ error: 'Failed to generate one-page Excel report: ' + err.message });
        }
    }
    /**
     * Export authorized records to CSV (Fallback)
     */
    static async exportCsv(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { search, size, movement, operationType, shippingLine, startDate, endDate } = req.query;
            const where = {};
            if (search && typeof search === 'string' && search.trim()) {
                const query = search.trim();
                where.OR = [
                    { containerNumber: { contains: query, mode: 'insensitive' } },
                    { entryNumber: { contains: query, mode: 'insensitive' } },
                    { exporterName: { contains: query, mode: 'insensitive' } },
                    { shippingLine: { contains: query, mode: 'insensitive' } },
                    { sealNumber: { contains: query, mode: 'insensitive' } },
                ];
            }
            if (size && typeof size === 'string')
                where.containerSize = size;
            if (movement && typeof movement === 'string')
                where.movementType = movement.toUpperCase();
            if (operationType && typeof operationType === 'string')
                where.operationType = operationType.toUpperCase();
            if (shippingLine && typeof shippingLine === 'string') {
                where.shippingLine = { contains: shippingLine, mode: 'insensitive' };
            }
            if (startDate || endDate) {
                where.operationDate = {};
                if (startDate)
                    where.operationDate.gte = new Date(startDate);
                if (endDate)
                    where.operationDate.lte = new Date(endDate);
            }
            const records = await prisma.dataEntryRecord.findMany({
                where,
                orderBy: { operationDate: 'desc' },
                take: 2000,
            });
            const escape = (val) => {
                if (val === null || val === undefined)
                    return '""';
                const str = String(val).replace(/"/g, '""');
                return `"${str}"`;
            };
            const headers = [
                'Report / Entry Ref',
                'Date',
                'Container Number',
                'Size',
                'Type',
                'Movement',
                'Activity / Operation',
                'Seal Number',
                'Shipping Line',
                'Exporter / Customer',
                'Status',
                'Created By',
                'Created At',
            ];
            const rows = records.map((r) => [
                escape(r.entryNumber),
                escape(new Date(r.operationDate).toISOString().split('T')[0]),
                escape(r.containerNumber),
                escape(r.containerSize),
                escape(r.containerType),
                escape(r.movementType),
                escape(r.operationType),
                escape(r.sealNumber),
                escape(r.shippingLine),
                escape(r.exporterName),
                escape(r.status),
                escape(r.createdByName),
                escape(r.createdAt.toISOString()),
            ]);
            const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="msk-daily-report-${new Date().toISOString().split('T')[0]}.csv"`);
            res.status(200).send(csvContent);
        }
        catch (err) {
            console.error('CSV export error:', err);
            res.status(500).json({ error: 'Failed to export records to CSV.' });
        }
    }
    /**
     * Send single entry operational summary by Email
     */
    static async sendEmail(req, res) {
        try {
            if (!req.user) {
                res.status(401).json({ error: 'Authentication required' });
                return;
            }
            const { id } = req.params;
            const { recipientEmail, customNote } = req.body;
            if (!recipientEmail || !recipientEmail.trim()) {
                res.status(400).json({ error: 'Recipient email address is required.' });
                return;
            }
            const record = await prisma.dataEntryRecord.findUnique({ where: { id } });
            if (!record) {
                res.status(404).json({ error: 'Record not found.' });
                return;
            }
            const result = await EmailService.sendOperationEntryEmail({
                entry: record,
                recipientEmail,
                customNote,
                userId: req.user.id,
                userName: req.user.name || req.user.email,
            });
            await prisma.dataEntryRecord.update({
                where: { id },
                data: {
                    emailSentCount: { increment: 1 },
                    lastEmailSentAt: new Date(),
                    lastEmailRecipient: recipientEmail.trim(),
                },
            });
            res.json({
                success: true,
                message: `Operational entry ${record.entryNumber} emailed successfully to ${recipientEmail.trim()}`,
                deliveryDetails: result,
            });
        }
        catch (err) {
            console.error('Send entry email error:', err);
            res.status(500).json({ error: 'Failed to send entry by email: ' + err.message });
        }
    }
}
