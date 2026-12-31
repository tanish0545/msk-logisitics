/**
 * Smart Network, Caching, Deduplication & Offline Draft Queue Engine
 *
 * Security & Accounting Rules:
 * - Never stores auth tokens, passwords, secrets, or sensitive credentials in cache.
 * - Strictly queues ONLY incomplete DRAFT invoices (`status === 'DRAFT'`) when offline.
 * - Final invoice issuance, number allocation, payment posting, reversals, and voiding
 *   NEVER queue offline and always require live server confirmation.
 * - Every queued draft carries a unique idempotencyKey so reconnecting never duplicates records.
 */

export type ConnectionState = 'online' | 'slow' | 'offline' | 'syncing' | 'error';

export interface CachedEntry<T = any> {
  data: T;
  etag?: string | null;
  savedAt: number;
  ttlMs: number;
}

export interface PendingDraft {
  localId: string;
  idempotencyKey: string;
  billType: string;
  label: string;
  payload: any;
  createdAt: string;
  status: 'pending' | 'syncing' | 'failed';
  attempts: number;
  lastError?: string;
}

export interface NetworkSnapshot {
  state: ConnectionState;
  latencyMs: number | null;
  pendingCount: number;
  lastSyncAt: string | null;
  lastSyncMessage: string | null;
  syncError: string | null;
  usingCachedData: boolean;
  cachedDataAt: string | null;
}

const CACHE_PREFIX = 'msk_cache_v1:';
const DRAFTS_STORAGE_KEY = 'msk_offline_drafts_v1';
const SLOW_LATENCY_THRESHOLD_MS = 1800;

let connectionState: ConnectionState =
  typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
let ewmaLatencyMs: number | null = null;
let consecutiveNetFailures = 0;
let lastSyncAt: string | null = null;
let lastSyncMessage: string | null = null;
let syncError: string | null = null;
let usingCachedData = false;
let cachedDataAt: string | null = null;
let pendingDrafts: PendingDraft[] = [];
let draftsLoaded = false;
let isSyncing = false;
let recoveryTimer: ReturnType<typeof setTimeout> | null = null;

const listeners = new Set<(snap: NetworkSnapshot) => void>();
const inFlightGets = new Map<string, Promise<any>>();
const memoryCache = new Map<string, CachedEntry>();
let activeSyncHandler: ((draft: PendingDraft) => Promise<any>) | null = null;

function emit() {
  const snap = getNetworkSnapshot();
  for (const cb of listeners) {
    try { cb(snap); } catch {}
  }
}

export function getNetworkSnapshot(): NetworkSnapshot {
  return {
    state: isSyncing ? 'syncing' : connectionState,
    latencyMs: ewmaLatencyMs !== null ? Math.round(ewmaLatencyMs) : null,
    pendingCount: pendingDrafts.length,
    lastSyncAt,
    lastSyncMessage,
    syncError,
    usingCachedData,
    cachedDataAt,
  };
}

export function subscribeNetwork(cb: (snap: NetworkSnapshot) => void): () => void {
  listeners.add(cb);
  cb(getNetworkSnapshot());
  return () => { listeners.delete(cb); };
}

export function markUsingCachedData(savedAtMs?: number | null): void {
  const nextAt = savedAtMs ? new Date(savedAtMs).toISOString() : null;
  if (!usingCachedData || cachedDataAt !== nextAt) {
    usingCachedData = true;
    cachedDataAt = nextAt;
    emit();
  }
}

export function clearCachedDataFlag(): void {
  if (usingCachedData || cachedDataAt) {
    usingCachedData = false;
    cachedDataAt = null;
    emit();
  }
}

export function recordRequestLatency(ms: number, ok: boolean, isNetworkFailure: boolean): void {
  if (isNetworkFailure) {
    consecutiveNetFailures++;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      connectionState = 'offline';
    } else if (consecutiveNetFailures >= 2) {
      connectionState = 'offline';
    } else {
      connectionState = 'error';
    }
    scheduleRecoveryProbe();
    emit();
    return;
  }

  consecutiveNetFailures = 0;
  if (recoveryTimer) {
    clearTimeout(recoveryTimer);
    recoveryTimer = null;
  }

  if (Number.isFinite(ms) && ms >= 0) {
    ewmaLatencyMs = ewmaLatencyMs === null ? ms : ewmaLatencyMs * 0.6 + ms * 0.4;
  }

  const prev = connectionState;
  connectionState = (ewmaLatencyMs !== null && ewmaLatencyMs >= SLOW_LATENCY_THRESHOLD_MS) ? 'slow' : 'online';
  if (ok) {
    usingCachedData = false;
    cachedDataAt = null;
  }
  emit();

  if ((prev === 'offline' || prev === 'error') && pendingDrafts.length > 0 && activeSyncHandler) {
    void syncPendingDrafts();
  }
}

function scheduleRecoveryProbe(): void {
  if (recoveryTimer || typeof window === 'undefined') return;
  recoveryTimer = setTimeout(async () => {
    recoveryTimer = null;
    if (connectionState !== 'offline' && connectionState !== 'error') return;
    try {
      const apiBase = window.electronAPI?.apiBaseUrl || '/api';
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      const t0 = Date.now();
      const r = await fetch(`${apiBase.replace(/\/+$/, '')}/system/ping`, {
        cache: 'no-store',
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (r.ok) {
        recordRequestLatency(Date.now() - t0, true, false);
        return;
      }
    } catch {}
    scheduleRecoveryProbe();
  }, 20000);
}

// Browser online/offline event listeners (installed once)
if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => {
    connectionState = 'offline';
    emit();
    scheduleRecoveryProbe();
  });
  window.addEventListener('online', () => {
    consecutiveNetFailures = 0;
    connectionState = 'online';
    emit();
    if (pendingDrafts.length > 0 && activeSyncHandler) {
      void syncPendingDrafts();
    }
  });
}

// ------------------------------------------------------------------
// Smart Persistent + Memory Cache (ETag + TTL + Last-Known-Good)
// ------------------------------------------------------------------
export function getCachedEntry<T = any>(key: string): CachedEntry<T> | null {
  const mem = memoryCache.get(key);
  if (mem) return mem as CachedEntry<T>;
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'number' || !('data' in parsed)) return null;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function setCachedEntry<T = any>(key: string, data: T, ttlMs: number, etag?: string | null): void {
  const entry: CachedEntry<T> = {
    data,
    etag: etag || null,
    savedAt: Date.now(),
    ttlMs,
  };
  memoryCache.set(key, entry);
  try {
    if (typeof localStorage === 'undefined') return;
    const serialized = JSON.stringify(entry);
    // Guard against exceeding localStorage quota (skip entries > 512 KB)
    if (serialized.length < 524_288) {
      localStorage.setItem(`${CACHE_PREFIX}${key}`, serialized);
    }
  } catch {
    // Quota full — memory cache still active
  }
}

export function touchCachedEntry(key: string): void {
  const existing = getCachedEntry(key);
  if (!existing) return;
  existing.savedAt = Date.now();
  memoryCache.set(key, existing);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(existing));
    }
  } catch {}
}

export function invalidateCachePrefix(prefix: string): void {
  for (const k of Array.from(memoryCache.keys())) {
    if (k.startsWith(prefix)) memoryCache.delete(k);
  }
  try {
    if (typeof localStorage === 'undefined') return;
    const fullPrefix = `${CACHE_PREFIX}${prefix}`;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(fullPrefix)) toRemove.push(k);
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {}
}

export function clearAllAppCache(): void {
  memoryCache.clear();
  inFlightGets.clear();
  try {
    if (typeof localStorage === 'undefined') return;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) toRemove.push(k);
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {}
}

// ------------------------------------------------------------------
// In-Flight GET Request Deduplication
// ------------------------------------------------------------------
export function getInFlight<T>(key: string): Promise<T> | undefined {
  return inFlightGets.get(key) as Promise<T> | undefined;
}

export function setInFlight<T>(key: string, promise: Promise<T>): Promise<T> {
  inFlightGets.set(key, promise);
  promise.finally(() => {
    if (inFlightGets.get(key) === promise) {
      inFlightGets.delete(key);
    }
  });
  return promise;
}

// ------------------------------------------------------------------
// Durable Offline Draft Queue (STRICTLY DRAFT INVOICES ONLY!)
// ------------------------------------------------------------------
async function persistDrafts(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(pendingDrafts));
    }
  } catch {}
  try {
    if (typeof window !== 'undefined' && typeof window.electronAPI?.saveOfflineDrafts === 'function') {
      await window.electronAPI.saveOfflineDrafts(pendingDrafts);
    }
  } catch {}
}

export async function initOfflineDrafts(syncHandler?: (draft: PendingDraft) => Promise<any>): Promise<PendingDraft[]> {
  if (syncHandler) activeSyncHandler = syncHandler;
  if (draftsLoaded) return pendingDrafts;
  draftsLoaded = true;

  let loaded: PendingDraft[] = [];
  try {
    if (typeof window !== 'undefined' && typeof window.electronAPI?.loadOfflineDrafts === 'function') {
      const fileDrafts = await window.electronAPI.loadOfflineDrafts();
      if (Array.isArray(fileDrafts)) loaded = fileDrafts;
    }
  } catch {}

  if (loaded.length === 0) {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DRAFTS_STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) loaded = parsed;
      }
    } catch {}
  }

  pendingDrafts = loaded.filter((d) => d && d.localId && d.payload && d.payload.status === 'DRAFT');
  emit();
  return pendingDrafts;
}

export function registerDraftSyncHandler(handler: (draft: PendingDraft) => Promise<any>): void {
  activeSyncHandler = handler;
}

export function listPendingDrafts(): PendingDraft[] {
  return [...pendingDrafts];
}

export async function enqueueOfflineDraft(payload: any, idempotencyKey: string): Promise<PendingDraft> {
  if (!payload || payload.status !== 'DRAFT') {
    throw new Error(
      'Only incomplete DRAFT invoices can be saved offline. Final invoices and payments require an active server connection.'
    );
  }
  const billType = String(payload.billType || 'TAX_INVOICE');
  const label = `${billType.replace(/_/g, ' ')} — ${payload.billToName || 'Unnamed Party'}`;
  const draft: PendingDraft = {
    localId: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    idempotencyKey,
    billType,
    label,
    payload: { ...payload, status: 'DRAFT', idempotencyKey },
    createdAt: new Date().toISOString(),
    status: 'pending',
    attempts: 0,
  };
  pendingDrafts = [draft, ...pendingDrafts];
  lastSyncMessage = 'Saved locally — pending sync';
  syncError = null;
  await persistDrafts();
  emit();
  return draft;
}

export async function removePendingDraft(localId: string): Promise<void> {
  pendingDrafts = pendingDrafts.filter((d) => d.localId !== localId);
  await persistDrafts();
  emit();
}

export async function syncPendingDrafts(): Promise<{ synced: number; failed: number }> {
  if (isSyncing || pendingDrafts.length === 0 || !activeSyncHandler) {
    return { synced: 0, failed: 0 };
  }
  isSyncing = true;
  syncError = null;
  lastSyncMessage = 'Synchronizing...';
  emit();

  let synced = 0;
  let failed = 0;
  const remaining: PendingDraft[] = [];

  for (const draft of pendingDrafts) {
    try {
      draft.status = 'syncing';
      draft.attempts += 1;
      await activeSyncHandler(draft);
      synced++;
    } catch (err: any) {
      failed++;
      draft.status = 'failed';
      draft.lastError = err?.message || 'Unable to sync — please retry.';
      remaining.push(draft);
    }
  }

  pendingDrafts = remaining;
  isSyncing = false;
  if (synced > 0 && failed === 0) {
    lastSyncAt = new Date().toISOString();
    lastSyncMessage = `Sync completed (${synced} draft${synced > 1 ? 's' : ''})`;
    syncError = null;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
    }
  } else if (failed > 0) {
    lastSyncMessage = null;
    syncError = `Unable to sync ${failed} draft${failed > 1 ? 's' : ''} — retry`;
  } else {
    lastSyncMessage = null;
  }

  await persistDrafts();
  emit();
  return { synced, failed };
}
