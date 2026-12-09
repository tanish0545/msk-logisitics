import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { config } from './config/index.js';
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
// Health Check Handler (Reports real PostgreSQL connectivity without exposing secrets)
const healthHandler = async (_req, res) => {
    const configured = Boolean(process.env.DATABASE_URL);
    const releaseChannelUrl = `https://github.com/${APP_META.publish.owner}/${APP_META.publish.repo}/releases`;
    const buildInfo = getClientBuildMetadata();
    if (!configured) {
        return res.json({
            status: 'DEGRADED',
            app: 'MSK Logistic Solution ERP',
            version: APP_META.version,
            buildId: buildInfo.buildId,
            clientBundleEntry: buildInfo.clientBundleEntry,
            releaseChannelUrl,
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
    const rawDb = process.env.DATABASE_URL || '';
    const databaseMode = rawDb.startsWith('file:') ? 'SQLITE_LOCAL' : 'CLOUD_POSTGRESQL';
    let maskedHost = 'cloud-postgres';
    try {
        if (!rawDb.startsWith('file:')) {
            const h = new URL(rawDb).hostname;
            maskedHost = h.length > 16 ? `${h.slice(0, 8)}...${h.slice(-10)}` : h;
        }
        else {
            maskedHost = 'local-sqlite';
        }
    }
    catch { }
    return res.json({
        status: dbCheck.ok ? 'ONLINE' : 'DEGRADED',
        app: 'MSK Logistic Solution ERP',
        version: APP_META.version,
        buildId: buildInfo.buildId,
        clientBundleEntry: buildInfo.clientBundleEntry,
        releaseChannelUrl,
        timestamp: new Date().toISOString(),
        gstMode: config.gst.isMock ? 'MOCK_SANDBOX' : 'LIVE_GSP',
        whatsappMode: config.whatsapp.isMock ? 'MOCK_SANDBOX' : 'LIVE_META_CLOUD_API',
        database: dbCheck.ok ? 'CONNECTED' : 'DISCONNECTED',
        databaseMode,
        databaseHost: maskedHost,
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
        buildId: buildInfo.buildId,
        buildHash: buildInfo.buildHash,
        clientBundleEntry: buildInfo.clientBundleEntry,
        builtAt: buildInfo.builtAt,
        releaseProvider: APP_META.publish.provider,
        releaseOwner: APP_META.publish.owner,
        releaseRepo: APP_META.publish.repo,
        releaseChannelUrl: `https://github.com/${APP_META.publish.owner}/${APP_META.publish.repo}/releases`,
        environment: config.environment,
    });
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
        setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
                res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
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
