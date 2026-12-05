/**
 * Normalizes Neon PgBouncer pooler connection URLs so Prisma disables prepared
 * statements (`pgbouncer=true`) and uses a compact connection pool (`connection_limit=5`)
 * instead of spawning 15+ idle connections per CPU core. Non-pooler URLs are returned as-is.
 */
export declare function normalizeDatabaseUrl(rawUrl?: string): string | undefined;
/**
 * Strips credentials from PostgreSQL URLs for safe diagnostic logging.
 */
export declare function sanitizeDatabaseUrl(rawUrl?: string): string;
export declare const config: {
    port: number;
    jwtSecret: string;
    environment: string;
    isProduction: boolean;
    allowedOrigins: string[];
    database: {
        configured: boolean;
        sanitizedUrl: string;
    };
    gst: {
        baseUrl: string;
        apiKey: string;
        apiSecret: string;
        isMock: boolean;
    };
    whatsapp: {
        accessToken: string;
        phoneNumberId: string;
        businessAccountId: string;
        verifyToken: string;
        isMock: boolean;
    };
};
