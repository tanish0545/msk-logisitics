import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import type { Prisma, PrismaClient as PrismaClientType } from '@prisma/client';
import { config, normalizeDatabaseUrl } from './config/index.js';

const require = createRequire(import.meta.url);

function loadPrismaModule(): any {
  // 1. Try explicit resources node_modules (production Electron desktop runtime)
  const resourcesPath = process.env.RESOURCES_PATH || (process as any).resourcesPath;
  if (resourcesPath) {
    const candidate = path.join(resourcesPath, 'node_modules', '@prisma', 'client');
    if (fs.existsSync(candidate)) {
      return require(candidate);
    }
  }

  // 2. Try adjacent resources folder relative to process.execPath
  if (process.execPath) {
    const execDir = path.dirname(process.execPath);
    const candidateFromExec = path.join(execDir, 'resources', 'node_modules', '@prisma', 'client');
    if (fs.existsSync(candidateFromExec)) {
      return require(candidateFromExec);
    }
  }

  // 3. Fallback to standard Node module resolution
  return require('@prisma/client');
}

// Ensure DATABASE_URL is normalized (e.g., pgbouncer=true & connection_limit for Neon pooler) before instantiating Prisma
if (process.env.DATABASE_URL) {
  process.env.DATABASE_URL = normalizeDatabaseUrl(process.env.DATABASE_URL);
} else if (config && process.env.DATABASE_URL) {
  process.env.DATABASE_URL = normalizeDatabaseUrl(process.env.DATABASE_URL);
}

const prismaPkg = loadPrismaModule();
const PrismaClientConstructor = prismaPkg.PrismaClient;

export interface DatabaseHealthState {
  configured: boolean;
  connected: boolean;
  lastCheckedAt: number;
  lastError: string | null;
}

interface GlobalPrismaStore {
  client?: PrismaClientType;
  middlewareRegistered?: boolean;
  reconnectPromise?: Promise<void> | null;
  verifyPromise?: Promise<{ ok: boolean; error?: string }> | null;
  dbState?: DatabaseHealthState;
}

const globalForPrisma = globalThis as unknown as { __mskPrismaStore?: GlobalPrismaStore };
if (!globalForPrisma.__mskPrismaStore) {
  globalForPrisma.__mskPrismaStore = {
    dbState: {
      configured: Boolean(process.env.DATABASE_URL),
      connected: false,
      lastCheckedAt: 0,
      lastError: null,
    },
  };
}

const store = globalForPrisma.__mskPrismaStore;
const dbState = store.dbState!;

// Strictly read-only queries safe for bounded automatic retry on transient socket drop.
// Mutations and in-transaction queries are NEVER automatically retried.
const SAFE_READ_ACTIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
]);

const TRANSIENT_PRISMA_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);

/**
 * Identifies transient or infrastructure PostgreSQL connectivity closures
 * (such as Neon idle socket closures, PgBouncer disconnects, or DNS/TCP drops).
 */
export function isDatabaseConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; name?: string };

  if (e.code && TRANSIENT_PRISMA_CODES.has(e.code)) {
    return true;
  }

  const msg = typeof e.message === 'string' ? e.message : '';
  if (!msg) return false;

  return (
    /kind:\s*Closed/i.test(msg) ||
    /Server has closed the connection/i.test(msg) ||
    /Can't reach database server/i.test(msg) ||
    /Timed out fetching a new connection from the connection pool/i.test(msg) ||
    /Connection reset/i.test(msg) ||
    /Connection terminated unexpectedly/i.test(msg) ||
    /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|EAI_AGAIN|ENOTFOUND|socket hang up/i.test(msg) ||
    (e.name === 'PrismaClientInitializationError' && !/authentication failed/i.test(msg))
  );
}

export function getDatabaseConnectionErrorMessage(): string {
  return 'Database connection is currently unavailable. Please verify network/database connectivity and try again.';
}

export function handleDatabaseError(
  res: { status: (code: number) => { json: (body: any) => any } },
  err: unknown
): boolean {
  if (!isDatabaseConnectionError(err)) return false;
  res.status(503).json({
    error: getDatabaseConnectionErrorMessage(),
    code: 'DATABASE_UNAVAILABLE',
  });
  return true;
}

export function sendControllerError(
  res: { status: (code: number) => { json: (body: any) => any } },
  err: unknown,
  fallbackMessage = 'An unexpected server error occurred. Please try again.'
): any {
  if (handleDatabaseError(res, err)) return;
  const e = err as { code?: string; message?: string } | undefined;
  if (e?.code === 'P2002') {
    return res.status(409).json({ error: 'A record with the same unique details already exists.' });
  }
  if (e?.code === 'P2025') {
    return res.status(404).json({ error: 'The requested record was not found.' });
  }
  if (e?.code === 'P2003') {
    return res.status(400).json({ error: 'Cannot complete this action because related records exist.' });
  }
  const safeDetail = typeof e?.message === 'string'
    ? e.message.replace(/(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@)/gi, '$1***$3')
    : String(err);
  console.error('[Controller Error]', fallbackMessage, safeDetail);
  return res.status(500).json({
    error: fallbackMessage,
  });
}

export function getDatabaseHealthState(): DatabaseHealthState {
  return {
    configured: Boolean(process.env.DATABASE_URL),
    connected: Boolean(process.env.DATABASE_URL) && dbState.connected,
    lastCheckedAt: dbState.lastCheckedAt,
    lastError: dbState.lastError,
  };
}

const isNewClient = !store.client;
export const prisma: PrismaClientType =
  store.client ||
  new PrismaClientConstructor({
    log:
      process.env.NODE_ENV === 'development'
        ? [
            { level: 'warn', emit: 'stdout' },
            { level: 'error', emit: 'event' },
          ]
        : [{ level: 'error', emit: 'event' }],
  });

if (isNewClient && typeof (prisma as any).$on === 'function') {
  (prisma as any).$on('error', (event: { message?: string }) => {
    const msg = String(event?.message || '');
    if (/kind:\s*Closed/i.test(msg) || /Server has closed the connection/i.test(msg)) {
      console.warn('[Prisma] Idle PostgreSQL connection closed by remote pooler; will reconnect automatically.');
      return;
    }
    const safeMsg = msg.replace(/(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@)/gi, '$1***$3');
    console.error('[Prisma Error]', safeMsg);
  });
}

store.client = prisma;

/**
 * Single-flight reconnect routine so concurrent failures serialize one clean
 * disconnect/reconnect cycle rather than flooding PostgreSQL with reconnect storms.
 */
export async function reconnectDatabase(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    dbState.connected = false;
    dbState.lastError = 'DATABASE_URL is not configured';
    throw new Error('DATABASE_URL is not configured');
  }

  if (store.reconnectPromise) {
    return store.reconnectPromise;
  }

  store.reconnectPromise = (async () => {
    try {
      await prisma.$disconnect().catch(() => {});
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbState.connected = true;
      dbState.lastError = null;
      dbState.lastCheckedAt = Date.now();
    } catch (err: any) {
      dbState.connected = false;
      dbState.lastCheckedAt = Date.now();
      dbState.lastError = err?.message || 'Reconnect failed';
      throw err;
    } finally {
      store.reconnectPromise = null;
    }
  })();

  return store.reconnectPromise;
}

if (!store.middlewareRegistered && typeof prisma.$use === 'function') {
  store.middlewareRegistered = true;

  prisma.$use(async (params: Prisma.MiddlewareParams, next: (params: Prisma.MiddlewareParams) => Promise<any>) => {
    const canRetrySafeRead =
      !params.runInTransaction && SAFE_READ_ACTIONS.has(params.action);

    const maxRetries = canRetrySafeRead ? 3 : 0;
    let attempt = 0;

    while (true) {
      try {
        const result = await next(params);
        dbState.connected = true;
        dbState.lastError = null;
        dbState.lastCheckedAt = Date.now();
        return result;
      } catch (err: any) {
        if (!isDatabaseConnectionError(err)) {
          throw err;
        }

        dbState.connected = false;
        dbState.lastCheckedAt = Date.now();
        dbState.lastError = err?.message || 'Database connection closed';

        if (attempt >= maxRetries) {
          throw err;
        }

        attempt++;
        const backoffMs = attempt === 1 ? 250 : attempt === 2 ? 750 : 1500;
        const isPoolTimeout = err?.code === 'P2024';
        console.warn(
          `[Prisma] Transient DB error (${err?.code || 'socket'}) on ${params.model || 'Raw'}.${params.action} (attempt ${attempt}/${maxRetries}). Retrying in ${backoffMs}ms...`
        );
        await new Promise((r) => setTimeout(r, backoffMs));
        if (!isPoolTimeout) {
          try {
            await reconnectDatabase();
          } catch {
            // Let final attempt or error bubble with real failure state
          }
        }
      }
    }
  });
}

/**
 * Verifies live PostgreSQL connectivity with an actual `SELECT 1` ping.
 * Never reports connected if unreachable or disconnected.
 */
export async function verifyDatabaseConnection(options: {
  force?: boolean;
  maxCacheAgeMs?: number;
  timeoutMs?: number;
} = {}): Promise<{ ok: boolean; error?: string }> {
  const { force = false, maxCacheAgeMs = 15000, timeoutMs = 18000 } = options;

  if (!process.env.DATABASE_URL) {
    dbState.configured = false;
    dbState.connected = false;
    dbState.lastCheckedAt = Date.now();
    dbState.lastError = 'DATABASE_URL is not configured';
    return { ok: false, error: dbState.lastError };
  }

  dbState.configured = true;
  const now = Date.now();
  if (!force && dbState.connected && now - dbState.lastCheckedAt <= maxCacheAgeMs) {
    return { ok: true };
  }

  if (store.verifyPromise) {
    return store.verifyPromise;
  }

  store.verifyPromise = (async () => {
    const pingOnce = async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          prisma.$queryRaw`SELECT 1`,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`Database ping timed out after ${timeoutMs}ms`)),
              timeoutMs
            );
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    try {
      await pingOnce();
      dbState.connected = true;
      dbState.lastCheckedAt = Date.now();
      dbState.lastError = null;
      return { ok: true };
    } catch (err: any) {
      const msg = err?.message || '';
      const isStaleSocket =
        err?.code === 'P1017' ||
        /kind:\s*Closed|Server has closed the connection|Connection reset|ECONNRESET/i.test(msg);

      if (isStaleSocket) {
        try {
          await reconnectDatabase();
          return { ok: true };
        } catch (recErr: any) {
          dbState.connected = false;
          dbState.lastCheckedAt = Date.now();
          dbState.lastError = recErr?.message || msg || 'Database ping failed';
          return { ok: false, error: dbState.lastError || undefined };
        }
      }

      dbState.connected = false;
      dbState.lastCheckedAt = Date.now();
      dbState.lastError = msg || 'Database ping failed';
      return { ok: false, error: dbState.lastError || undefined };
    } finally {
      store.verifyPromise = null;
    }
  })();

  return store.verifyPromise;
}

/**
 * Connects and verifies PostgreSQL readiness at backend startup before dependent
 * tasks run. Retries briefly for serverless compute wakeups.
 */
export async function ensureDatabaseConnectedOnStartup(maxAttempts = 2): Promise<boolean> {
  if (!process.env.DATABASE_URL) {
    dbState.configured = false;
    dbState.connected = false;
    dbState.lastError = 'DATABASE_URL is not configured';
    return false;
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const check = await verifyDatabaseConnection({ force: true, timeoutMs: 18000 });
      if (check.ok) {
        return true;
      }
    } catch (err: any) {
      dbState.connected = false;
      dbState.lastError = err?.message || 'Startup connection failed';
    }

    if (attempt < maxAttempts) {
      const waitMs = attempt * 750;
      const safeReason = (dbState.lastError || 'unknown error').replace(/(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@)/gi, '$1***$3');
      console.warn(`[Database] Startup verification attempt ${attempt}/${maxAttempts} failed (${safeReason}). Retrying in ${waitMs}ms...`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }

  return false;
}

/**
 * Gracefully closes the shared Prisma connection pool on process shutdown.
 */
export async function disconnectDatabase(): Promise<void> {
  try {
    await prisma.$disconnect();
  } catch (err: any) {
    console.warn('[Database] Error during disconnect:', err?.message || err);
  } finally {
    dbState.connected = false;
    dbState.lastCheckedAt = Date.now();
  }
}

export default prisma;
