import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Initial dotenv attempt from process.cwd()
dotenv.config();
/**
 * Normalizes Neon PgBouncer pooler connection URLs so Prisma disables prepared
 * statements (`pgbouncer=true`) and uses a compact connection pool (`connection_limit=5`)
 * instead of spawning 15+ idle connections per CPU core. Non-pooler URLs are returned as-is.
 */
export function normalizeDatabaseUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string')
        return rawUrl;
    const trimmed = rawUrl.trim();
    if (!trimmed)
        return trimmed;
    try {
        const parsed = new URL(trimmed);
        const isNeonPooler = parsed.hostname.includes('-pooler.') && parsed.hostname.endsWith('.neon.tech');
        if (!isNeonPooler)
            return trimmed;
        const qIdx = trimmed.indexOf('?');
        const base = qIdx >= 0 ? trimmed.slice(0, qIdx) : trimmed;
        const params = new URLSearchParams(qIdx >= 0 ? trimmed.slice(qIdx + 1) : '');
        if (!params.has('pgbouncer'))
            params.set('pgbouncer', 'true');
        const existingLimit = parseInt(params.get('connection_limit') || '0', 10) || 0;
        if (existingLimit < 12)
            params.set('connection_limit', '12');
        if (!params.has('connect_timeout'))
            params.set('connect_timeout', '15');
        if (!params.has('pool_timeout'))
            params.set('pool_timeout', '20');
        return `${base}?${params.toString()}`;
    }
    catch {
        return trimmed;
    }
}
/**
 * Strips credentials from PostgreSQL URLs for safe diagnostic logging.
 */
export function sanitizeDatabaseUrl(rawUrl) {
    if (!rawUrl)
        return '(not configured)';
    try {
        const parsed = new URL(rawUrl);
        return `${parsed.protocol}//***:***@${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname}${parsed.search}`;
    }
    catch {
        return '(invalid url)';
    }
}
// Helper to load either .env or config.json
function loadFromConfigFile(filePath) {
    try {
        if (!fs.existsSync(filePath))
            return false;
        if (filePath.endsWith('.json')) {
            const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            if (parsed.DATABASE_URL && !process.env.DATABASE_URL) {
                process.env.DATABASE_URL = parsed.DATABASE_URL;
            }
            if (parsed.JWT_SECRET && !process.env.JWT_SECRET) {
                process.env.JWT_SECRET = parsed.JWT_SECRET;
            }
            if (parsed.PORT && !process.env.PORT) {
                process.env.PORT = String(parsed.PORT);
            }
            return Boolean(process.env.DATABASE_URL);
        }
        else {
            dotenv.config({ path: filePath });
            return Boolean(process.env.DATABASE_URL);
        }
    }
    catch {
        return false;
    }
}
// In packaged Electron runtime or nested paths, check alternative locations if variables not yet set
if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
    const userData = process.env.USER_DATA_PATH;
    const candidateConfigPaths = [
        ...(userData ? [
            path.join(userData, 'config.json'),
            path.join(userData, '.env'),
        ] : []),
        ...(process.env.RESOURCES_PATH ? [
            path.join(process.env.RESOURCES_PATH, 'config.json'),
            path.join(process.env.RESOURCES_PATH, '.env'),
            path.join(path.dirname(process.env.RESOURCES_PATH), 'config.json'),
            path.join(path.dirname(process.env.RESOURCES_PATH), '.env'),
        ] : []),
        ...(process.execPath ? [
            path.join(path.dirname(process.execPath), 'config.json'),
            path.join(path.dirname(process.execPath), '.env'),
            path.join(path.dirname(process.execPath), 'resources', 'config.json'),
            path.join(path.dirname(process.execPath), 'resources', '.env'),
        ] : []),
        path.resolve(process.cwd(), 'config.json'),
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), 'server', '.env'),
        path.resolve(__dirname, '../../.env'),
        path.resolve(__dirname, '../.env'),
    ];
    for (const configCandidate of candidateConfigPaths) {
        if (loadFromConfigFile(configCandidate)) {
            if (process.env.DATABASE_URL && process.env.JWT_SECRET)
                break;
        }
    }
}
if (process.env.DATABASE_URL) {
    process.env.DATABASE_URL = normalizeDatabaseUrl(process.env.DATABASE_URL);
}
const isProduction = process.env.NODE_ENV === 'production';
const defaultDevSecret = 'msk-dev-fallback-jwt-secret-do-not-use-in-production-2026';
let jwtSecret = process.env.JWT_SECRET || defaultDevSecret;
// Allowed CORS origins (can be comma-separated list e.g. "https://msklogisticsolution.com,https://app.msklogisticsolution.com")
const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
    : ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:5000', 'http://127.0.0.1:5000'];
export const config = {
    port: parseInt(process.env.PORT || '5000', 10),
    jwtSecret,
    environment: process.env.NODE_ENV || 'development',
    isProduction,
    allowedOrigins,
    database: {
        configured: Boolean(process.env.DATABASE_URL),
        sanitizedUrl: sanitizeDatabaseUrl(process.env.DATABASE_URL),
    },
    // GST API Configuration
    gst: {
        baseUrl: process.env.GST_API_BASE_URL || 'https://api.mastergst.com',
        apiKey: process.env.GST_API_KEY || '',
        apiSecret: process.env.GST_API_SECRET || '',
        isMock: !process.env.GST_API_KEY,
    },
    // WhatsApp Business API Configuration
    whatsapp: {
        accessToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
        phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
        businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
        verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || 'logibill_webhook_token_2026',
        isMock: !process.env.WHATSAPP_ACCESS_TOKEN,
    },
};
