import type { PrismaClient as PrismaClientType } from '@prisma/client';
export interface DatabaseHealthState {
    configured: boolean;
    connected: boolean;
    lastCheckedAt: number;
    lastError: string | null;
}
/**
 * Identifies transient or infrastructure PostgreSQL connectivity closures
 * (such as Neon idle socket closures, PgBouncer disconnects, or DNS/TCP drops).
 */
export declare function isDatabaseConnectionError(err: unknown): boolean;
export declare function getDatabaseConnectionErrorMessage(): string;
export declare function handleDatabaseError(res: {
    status: (code: number) => {
        json: (body: any) => any;
    };
}, err: unknown): boolean;
export declare function sendControllerError(res: {
    status: (code: number) => {
        json: (body: any) => any;
    };
}, err: unknown, fallbackMessage?: string): any;
export declare function getDatabaseHealthState(): DatabaseHealthState;
export declare const prisma: PrismaClientType;
/**
 * Single-flight reconnect routine so concurrent failures serialize one clean
 * disconnect/reconnect cycle rather than flooding PostgreSQL with reconnect storms.
 */
export declare function reconnectDatabase(): Promise<void>;
/**
 * Verifies live PostgreSQL connectivity with an actual `SELECT 1` ping.
 * Never reports connected if unreachable or disconnected.
 */
export declare function verifyDatabaseConnection(options?: {
    force?: boolean;
    maxCacheAgeMs?: number;
    timeoutMs?: number;
}): Promise<{
    ok: boolean;
    error?: string;
}>;
/**
 * Connects and verifies PostgreSQL readiness at backend startup before dependent
 * tasks run. Retries briefly for serverless compute wakeups.
 */
export declare function ensureDatabaseConnectedOnStartup(maxAttempts?: number): Promise<boolean>;
/**
 * Gracefully closes the shared Prisma connection pool on process shutdown.
 */
export declare function disconnectDatabase(): Promise<void>;
export default prisma;
