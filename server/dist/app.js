import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import https from 'https';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { config } from './config/index.js';
import { gzipMiddleware } from './utils/httpCache.js';
import { verifyDatabaseConnection, isDatabaseConnectionError, getDatabaseConnectionErrorMessage, } from './prisma.js';
import apiRouter from './routes/api.js';
import { InvoiceController } from './controllers/invoiceController.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
function resolveAppPackageMetadata() {
    const resourcesPath = process.env.RESOURCES_PATH || process.resourcesPath || '';
    const candidates = [
        path.resolve(__dirname, '../../package.json'),
        path.resolve(__dirname, '../package.json'),
        path.resolve(process.cwd(), 'package.json'),
        ...(resourcesPath ? [path.resolve(resourcesPath, 'app.asar/package.json'), path.resolve(resourcesPath, 'package.json')] : []),
    ];
    for (const pkgPath of candidates) {
        try {
            if (pkgPath && fs.existsSync(pkgPath)) {
                const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
                if (parsed && typeof parsed.version === 'string' && parsed.name === 'logistics-erp') {
                    const pub = Array.isArray(parsed.build?.publish) ? parsed.build.publish[0] : parsed.build?.publish;
                    return {
                        version: parsed.version,
                        publish: {
                            provider: pub?.provider || 'github',
                            owner: pub?.owner || 'tanish0545',
                            repo: pub?.repo || 'msk-logisitics',
                        },
                    };
                }
            }
        }
        catch { }
    }
    return {
        version: '1.1.0',
        publish: { provider: 'github', owner: 'tanish0545', repo: 'msk-logisitics' },
    };
}
const APP_META = resolveAppPackageMetadata();
const app = express();
// Trust reverse proxy (Vercel, Nginx, Cloudflare)
app.set('trust proxy', 1);
// Enterprise HTTP Security Headers via Helmet
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
            connectSrc: ["'self'", 'https:', 'http:'],
            objectSrc: ["'none'"],
            frameAncestors: ["'self'"],
        },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allows static assets and PDFs
    hsts: config.isProduction ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
}));
// Restricted CORS Configuration
app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps, curl, or same-origin server requests)
        if (!origin)
            return callback(null, true);
        // Check if origin is allowed (including the active local desktop server origin when Electron selects an alternate port)
        const activeLocalOrigins = [
            `http://localhost:${config.port}`,
            `http://127.0.0.1:${config.port}`,
        ];
        // Allow loopback desktop renderer origins (Electron serves packaged UI on 127.0.0.1 / localhost dynamic port)
        const isLoopbackOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
        if (config.allowedOrigins.includes(origin) ||
            activeLocalOrigins.includes(origin) ||
            isLoopbackOrigin ||
            origin.endsWith('.vercel.app') ||
            (!config.isProduction && (origin.includes('localhost') || origin.includes('127.0.0.1')))) {
            callback(null, true);
        }
        else {
            callback(new Error(`CORS policy: Access denied for origin ${origin}`));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    exposedHeaders: ['Content-Disposition', 'X-Excel-Pagination', 'X-Excel-Rows'],
}));
// Secure JSON Body Parsing with reasonable payload boundaries
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
// Zero-dependency gzip compression for JSON payloads > 1 KB (cuts bandwidth 70-85% on slow links)
app.use('/api/', gzipMiddleware);
// Ultra-lightweight connectivity & latency probe (zero DB round trip)
app.get('/api/system/ping', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true, v: APP_META.version, t: Date.now() });
});
// Global API Rate Limiter (300 requests per minute per IP)
const globalApiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
});
app.use('/api/', globalApiLimiter);
// Strict Rate Limiting for Authentication (10 attempts per 15 minutes per IP)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Please wait 15 minutes before trying again.' },
});
app.use('/api/auth/login', authLimiter);
app.use('/auth/login', authLimiter);
// Serve static images & assets with caching headers
app.use('/images', express.static(path.resolve(__dirname, '../public/images'), {
    maxAge: config.isProduction ? '7d' : '1h',
    etag: true,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    },
}));
app.use('/assets', express.static(path.resolve(__dirname, '../assets'), {
    maxAge: config.isProduction ? '7d' : '1h',
    etag: true,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    },
}));
// Health Check Handler (Reports real connectivity without exposing repo URLs, hostnames, or secrets)
const healthHandler = async (_req, res) => {
    const configured = Boolean(process.env.DATABASE_URL);
    if (!configured) {
        return res.json({
            status: 'DEGRADED',
            app: 'MSK Logistic Solution ERP',
            version: APP_META.version,
            timestamp: new Date().toISOString(),
            gstMode: config.gst.isMock ? 'MOCK_SANDBOX' : 'LIVE_GSP',
            whatsappMode: config.whatsapp.isMock ? 'MOCK_SANDBOX' : 'LIVE_META_CLOUD_API',
            database: 'NEEDS_DATABASE_URL',
            databaseConfigured: false,
            databaseHealthy: false,
            environment: config.environment,
        });
    }
    const dbCheck = await verifyDatabaseConnection({ timeoutMs: 4000, maxCacheAgeMs: 15000 });
    return res.json({
        status: dbCheck.ok ? 'ONLINE' : 'DEGRADED',
        app: 'MSK Logistic Solution ERP',
        version: APP_META.version,
        timestamp: new Date().toISOString(),
        gstMode: config.gst.isMock ? 'MOCK_SANDBOX' : 'LIVE_GSP',
        whatsappMode: config.whatsapp.isMock ? 'MOCK_SANDBOX' : 'LIVE_META_CLOUD_API',
        database: dbCheck.ok ? 'CONNECTED' : 'DISCONNECTED',
        databaseConfigured: true,
        databaseHealthy: dbCheck.ok,
        environment: config.environment,
    });
};
app.get('/api/health', healthHandler);
app.get('/health', healthHandler);
app.get('/api/system/version', (_req, res) => {
    const buildInfo = getClientBuildMetadata();
    res.json({
        name: 'MSK Logistic Solution ERP',
        version: APP_META.version,
        builtAt: buildInfo.builtAt,
    });
});
// Server-side update metadata proxy (keeps repository host/owner/name strictly private on the server)
let cachedLatestUpdate = null;
function fetchLatestReleaseFromUpstream(timeoutMs = 6000) {
    return new Promise((resolve, reject) => {
        const req = https.get({
            hostname: 'api.github.com',
            path: `/repos/${encodeURIComponent(APP_META.publish.owner)}/${encodeURIComponent(APP_META.publish.repo)}/releases/latest`,
            headers: {
                'User-Agent': `MSK-Logistics-ERP/${APP_META.version}`,
                Accept: 'application/vnd.github+json',
            },
            timeout: timeoutMs,
        }, (upstreamRes) => {
            let raw = '';
            upstreamRes.setEncoding('utf8');
            upstreamRes.on('data', (chunk) => {
                raw += chunk;
                if (raw.length > 524288)
                    req.destroy();
            });
            upstreamRes.on('end', () => {
                try {
                    resolve({
                        statusCode: upstreamRes.statusCode || 500,
                        data: raw ? JSON.parse(raw) : null,
                    });
                }
                catch {
                    resolve({ statusCode: 502, data: null });
                }
            });
        });
        req.on('timeout', () => {
            req.destroy(new Error('Update service request timed out'));
        });
        req.on('error', (err) => reject(err));
    });
}
function sanitizeReleaseNotesForClient(rawNotes) {
    if (!rawNotes || typeof rawNotes !== 'string')
        return '';
    const out = [];
    for (const rawLine of rawNotes.replace(/\r\n/g, '\n').split('\n')) {
        const trimmed = rawLine.trim();
        if (!trimmed) {
            out.push('');
            continue;
        }
        if (/^#{1,6}\s+/.test(trimmed)) {
            const heading = trimmed.replace(/^#{1,6}\s+/, '');
            if (/unsigned|pipeline|ci\/cd|github|developer|repository/i.test(heading)) {
                out.push('### Important Changes');
            }
            else {
                out.push(trimmed);
            }
            continue;
        }
        const lower = trimmed.toLowerCase();
        if (/certificate-free release pipeline|allow_unsigned_windows_release|verify-win-unsigned|asar parity|github actions|github release|deployment pipeline|workflow|ci\/cd|reset-operational-data\.cjs|commit\s+[0-9a-f]{7,}|pull request|push to main|git tag/.test(lower)) {
            continue;
        }
        if (/unsigned installer notice/.test(lower)) {
            out.push('- **Installation Notice**: Windows may display a SmartScreen or Unknown Publisher prompt during installation. Choose More info -> Run anyway to continue installing MSK Logistics ERP.');
            continue;
        }
        if (/important upgrade note/.test(lower)) {
            out.push('- **Upgrade Guidance**: Existing v1.1.4 desktop users can update directly from Check for Updates. Earlier versions should run the new Setup installer over the existing installation without uninstalling so all settings and records remain preserved.');
            continue;
        }
        if (/clean client-ready seed|server\/prisma\/seed\.ts/.test(lower)) {
            out.push('- **Clean Client Setup**: Removed all sample/test records and demo accounts while preserving company profile, official contact details, GST rates, standard invoice terms, bill types, and service presets.');
            continue;
        }
        if (/zero-state form defaults/.test(lower)) {
            out.push('- **Cleaner Invoice Forms**: Empty Container, Credit Note, and Charge Master forms keep clean defaults without preselecting a customer.');
            continue;
        }
        if (/canonical 4-clause terms default|companysettings\.termsandconditions/.test(lower)) {
            out.push('- **Standard Invoice Terms**: Updated default Terms & Conditions to the approved four-clause MSMED payment and GST format.');
            continue;
        }
        if (/all v1\.1\.4 features preserved/.test(lower)) {
            out.push('- **Included Modules**: Party-Wise Charges & Tariffs, official contact number 8425070994, two-table H&T invoice layout, Remarks section, custom Bill Type options, Copy Type selection, and 20/40 container size options.');
            continue;
        }
        const clean = trimmed
            .replace(/https?:\/\/(?:api\.|raw\.)?(?:github(?:usercontent)?|gitlab|bitbucket)\.(?:com|io)\/\S+/gi, '')
            .replace(/\b(?:github\s+releases?|github\s+actions|github|gitlab|bitbucket|repository\s+url|repository|release\s+page|release\s+feed|ci\/cd)\b/gi, '')
            .replace(/\b(?:tanish0545|manasmhatre-2005|msk-logisitics|msk-logistics)\b/gi, '')
            .replace(/\b(?:verifyUpdateCodeSignature|ALLOW_UNSIGNED_WINDOWS_RELEASE|electron-updater|latest\.yml|app-update\.yml|blockmap|SHA-512|sha512|ASAR|Prisma|Neon PostgreSQL|PostgreSQL|seed\.ts|reset-operational-data\.cjs|verify-win-unsigned\.cjs)\b/gi, '')
            .replace(/\b(?:server|client|scripts|resources)\/[a-zA-Z0-9._/-]+/g, '')
            .replace(/\b[0-9a-f]{7,40}\b/g, (m) => (/^[0-9]+$/.test(m) ? m : ''))
            .replace(/\(\s*[,;:\s]*\)/g, '')
            .replace(/\s{2,}/g, ' ')
            .trim();
        if (clean && clean !== '-' && clean.length >= 6)
            out.push(clean);
    }
    return out.join('\n').trim();
}
app.get('/api/system/updates/latest', async (_req, res) => {
    const now = Date.now();
    if (cachedLatestUpdate && now - cachedLatestUpdate.fetchedAt < 60000) {
        return res.json(cachedLatestUpdate.payload);
    }
    try {
        const { statusCode, data } = await fetchLatestReleaseFromUpstream();
        if (statusCode === 404) {
            return res.status(404).json({
                error: 'No software update is currently available. Please check again later.',
            });
        }
        if (statusCode < 200 || statusCode >= 300 || !data) {
            return res.status(502).json({
                error: 'Unable to reach the software update service right now. Please try again later.',
            });
        }
        const assets = Array.isArray(data?.assets) ? data.assets : [];
        const exeAsset = assets.find((a) => String(a?.name || '').toLowerCase().endsWith('.exe'));
        const hasUpdaterManifest = assets.some((a) => String(a?.name || '').toLowerCase() === 'latest.yml');
        const tag = String(data?.tag_name || '').replace(/^v/i, '').trim();
        const payload = {
            version: tag || APP_META.version,
            releaseDate: data?.published_at || null,
            releaseName: `MSK Logistics ERP v${tag || APP_META.version}`,
            releaseNotes: sanitizeReleaseNotesForClient(typeof data?.body === 'string' ? data.body : ''),
            fileSize: exeAsset?.size ? Number(exeAsset.size) : null,
            hasDesktopInstaller: Boolean(exeAsset && hasUpdaterManifest),
        };
        cachedLatestUpdate = { fetchedAt: now, payload };
        return res.json(payload);
    }
    catch (err) {
        console.warn('[Updates] Failed to fetch latest software release metadata:', err?.message || err);
        return res.status(502).json({
            error: 'Unable to reach the software update service right now. Please try again later.',
        });
    }
});
// Read-only live database connectivity verification endpoint (always runs fresh ping)
app.get('/api/health/db', async (_req, res) => {
    if (!process.env.DATABASE_URL) {
        return res.status(503).json({
            status: 'NOT_CONFIGURED',
            database: 'NEEDS_DATABASE_URL',
            databaseHealthy: false,
            error: 'DATABASE_CONFIGURATION_REQUIRED',
            message: 'Database connection string is not configured.',
        });
    }
    const dbCheck = await verifyDatabaseConnection({ force: true, timeoutMs: 18000 });
    if (dbCheck.ok) {
        return res.json({
            status: 'CONNECTED',
            database: 'CONNECTED',
            databaseHealthy: true,
        });
    }
    return res.status(503).json({
        status: 'UNREACHABLE',
        database: 'DISCONNECTED',
        databaseHealthy: false,
        error: 'DATABASE_UNAVAILABLE',
        message: getDatabaseConnectionErrorMessage(),
    });
});
// Direct Public Bill PDF Opening (Scan QR -> Native Mobile PDF Viewer)
// Exactly matches requirement: Scan QR -> Original Bill PDF opens directly in phone viewer
app.get([
    '/bills/:token',
    '/bills/:token.pdf',
    '/bill/:token',
    '/bill/:token.pdf',
    '/verify-bill/:token/pdf',
    '/credit-notes/verify/:token',
    '/invoices/verify/:token',
    '/ht-bills/verify/:token',
    '/empty-containers/verify/:token',
], InvoiceController.streamDirectBillPdf);
app.get('/verify-bill/:token', InvoiceController.verifyBill);
// Authenticated & Public API routes mounted strictly on /api
app.use('/api', apiRouter);
// Resolve and serve static frontend SPA (client/dist) in development, production, and packaged Electron (app.asar)
function getClientDistPath() {
    const resourcesPath = process.env.RESOURCES_PATH || process.resourcesPath || '';
    const candidates = [
        path.resolve(__dirname, '../../client/dist'),
        path.resolve(__dirname, '../client/dist'),
        path.resolve(process.cwd(), 'client/dist'),
        path.resolve(resourcesPath, 'app.asar/client/dist'),
        path.resolve(resourcesPath, 'app/client/dist'),
        path.resolve(resourcesPath, 'client/dist'),
    ];
    for (const c of candidates) {
        if (c && fs.existsSync(path.join(c, 'index.html'))) {
            return c;
        }
    }
    return null;
}
const clientDist = getClientDistPath();
function getClientBuildMetadata() {
    try {
        if (clientDist) {
            const idxPath = path.join(clientDist, 'index.html');
            if (fs.existsSync(idxPath)) {
                const html = fs.readFileSync(idxPath, 'utf8');
                const buildHash = crypto.createHash('sha256').update(html).digest('hex').slice(0, 8);
                const entryMatch = html.match(/src=["']\/assets\/(index-[^"']+\.js)["']/i);
                const clientBundleEntry = entryMatch ? entryMatch[1] : 'index.js';
                const builtAt = fs.statSync(idxPath).mtime.toISOString();
                return {
                    buildId: `${APP_META.version}+${buildHash}`,
                    buildHash,
                    clientBundleEntry,
                    builtAt,
                };
            }
        }
    }
    catch { }
    return {
        buildId: `${APP_META.version}+dev`,
        buildHash: 'dev',
        clientBundleEntry: 'vite-dev',
        builtAt: null,
    };
}
if (clientDist) {
    console.log(`[Express] Serving static client SPA from: ${clientDist}`);
    app.use(express.static(clientDist, {
        maxAge: config.isProduction ? '7d' : '1h',
        etag: true,
        setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
                res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            }
            else if (/[\\/]assets[\\/].*-[A-Za-z0-9_-]{6,}\.(js|css|woff2?)$/i.test(filePath)) {
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
            else if (/[\\/]images[\\/]/i.test(filePath)) {
                res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
            }
        },
    }));
    // SPA Fallback: serve index.html for non-API, non-static GET routes
    app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') ||
            req.path.startsWith('/images') ||
            req.path.startsWith('/assets') ||
            req.path.startsWith('/bills') ||
            req.path.startsWith('/bill') ||
            req.path.startsWith('/verify-bill') ||
            req.path.startsWith('/credit-notes/verify') ||
            req.path.startsWith('/invoices/verify') ||
            req.path.startsWith('/ht-bills/verify') ||
            req.path.startsWith('/empty-containers/verify')) {
            return next();
        }
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(path.join(clientDist, 'index.html'));
    });
}
// Centralized Production Error Handling Middleware (prevents stack trace leaks)
app.use((err, _req, res, _next) => {
    console.error('Unhandled server error:', err);
    if (isDatabaseConnectionError(err)) {
        return res.status(503).json({
            error: getDatabaseConnectionErrorMessage(),
            code: 'DATABASE_UNAVAILABLE',
        });
    }
    if (err.message && err.message.includes('CORS policy')) {
        return res.status(403).json({ error: err.message });
    }
    return res.status(500).json({
        error: config.isProduction ? 'An unexpected server error occurred.' : err.message,
    });
});
export default app;
