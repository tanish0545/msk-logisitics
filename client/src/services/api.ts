import {
  User,
  Party,
  PartyCharge,
  Exporter,
  Job,
  Container,
  ChargeMaster,
  Invoice,
  Payment,
  WhatsAppMessage,
  WhatsAppTemplate,
  AuditLog,
  CompanySettings,
  GSTVerificationResult,
  PartyOutstandingSummary,
  DataEntryRecord,
  DataEntryReferenceData,
  OperationalContextData,
  CartingRecord,
  CartingReferenceData,
} from '../types/index';
import {
  getCachedEntry,
  setCachedEntry,
  touchCachedEntry,
  invalidateCachePrefix,
  clearAllAppCache,
  getInFlight,
  setInFlight,
  recordRequestLatency,
  markUsingCachedData,
  clearCachedDataFlag,
  enqueueOfflineDraft,
  registerDraftSyncHandler,
  initOfflineDrafts,
  syncPendingDrafts,
  getNetworkSnapshot,
} from './networkCache';

export function isLikelyNetworkError(err: any): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('request timed out') ||
    msg.includes('econnrefused') ||
    msg.includes('err_internet_disconnected')
  );
}

let activeSearchController: AbortController | null = null;

function dispatchErpEvent(name: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(name));
  }
}

const isFile = typeof window !== 'undefined' && window.location.protocol === 'file:';
export const API_BASE = (() => {
  const envUrl = (import.meta as any)?.env?.VITE_API_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.electronAPI?.apiBaseUrl) {
    return window.electronAPI.apiBaseUrl.replace(/\/+$/, '');
  }
  return isFile ? 'http://localhost:5000/api' : '/api';
})();

function getHeaders(): HeadersInit {
  const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ik_${crypto.randomUUID()}`;
  }
  return `ik_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number;
  cacheKey?: string;
  cacheTtlMs?: number;
  allowOfflineCache?: boolean;
  forceRefresh?: boolean;
  skipRetry?: boolean;
}

function getEffectiveAuthScope(): string {
  const token =
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token') || ''
      : '';
  // Never store the raw token in cache keys; use a tiny non-sensitive hash suffix
  let h = 0;
  for (let i = 0; i < token.length; i++) {
    h = (Math.imul(31, h) + token.charCodeAt(i)) | 0;
  }
  return h.toString(36);
}

async function fetchWithTimeout(
  url: string,
  fetchOptions: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal | null
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    return await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (externalSignal?.aborted && !timedOut) {
      const abortErr = new Error('Request cancelled') as Error & { isCancelled?: boolean };
      abortErr.name = 'AbortError';
      abortErr.isCancelled = true;
      throw abortErr;
    }
    if (timedOut || err?.name === 'AbortError') {
      throw new Error(
        'Request timed out waiting for the server. Please check Invoices/Drafts to confirm if it already saved before trying again.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const {
    timeoutMs,
    signal: externalSignal,
    cacheKey,
    cacheTtlMs = 0,
    allowOfflineCache = false,
    forceRefresh = false,
    skipRetry = false,
    ...fetchOptions
  } = options;

  const method = String(fetchOptions.method || 'GET').toUpperCase();
  const isSafeRead = method === 'GET' || method === 'HEAD';
  const isAuthEndpoint = endpoint.includes('/auth/');
  const scopedCacheKey =
    isSafeRead && cacheKey && !isAuthEndpoint ? `${cacheKey}:${getEffectiveAuthScope()}` : null;
  const cached = scopedCacheKey ? getCachedEntry<T>(scopedCacheKey) : null;

  // 1. Fresh cache hit (zero network bytes!)
  if (scopedCacheKey && cached && !forceRefresh && Date.now() - cached.savedAt < cacheTtlMs) {
    return cached.data;
  }

  // 2. If offline & cached snapshot allowed, return immediately without hanging
  if (
    scopedCacheKey &&
    allowOfflineCache &&
    cached &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false
  ) {
    markUsingCachedData(cached.savedAt);
    return cached.data;
  }

  // 3. In-flight GET deduplication (skip when caller passes an abortable signal)
  const dedupKey = isSafeRead && !externalSignal && !forceRefresh ? `GET:${endpoint}:${getEffectiveAuthScope()}` : null;
  if (dedupKey) {
    const existing = getInFlight<T>(dedupKey);
    if (existing) return existing;
  }

  const effectiveTimeout = timeoutMs ?? (isSafeRead ? 25000 : 45000);
  const maxRetries = isSafeRead && !skipRetry ? 2 : 0;

  const execute = async (): Promise<T> => {
    const headers: Record<string, string> = {
      ...(getHeaders() as Record<string, string>),
      ...((fetchOptions.headers as Record<string, string>) || {}),
    };
    if (scopedCacheKey && cached?.etag && !forceRefresh) {
      headers['If-None-Match'] = cached.etag;
    }

    let lastErr: any = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        const delayMs = attempt === 1 ? 400 : 1000;
        await new Promise((r) => setTimeout(r, delayMs));
      }

      const t0 = Date.now();
      try {
        const res = await fetchWithTimeout(
          `${API_BASE}${endpoint}`,
          { ...fetchOptions, method, headers },
          effectiveTimeout,
          externalSignal
        );

        // Conditional GET match: zero payload bytes transferred!
        if (res.status === 304 && scopedCacheKey && cached) {
          recordRequestLatency(Date.now() - t0, true, false);
          touchCachedEntry(scopedCacheKey);
          clearCachedDataFlag();
          return cached.data;
        }

        // Retry transient upstream errors for safe GET/HEAD only
        if (!res.ok && isSafeRead && attempt < maxRetries && (res.status === 502 || res.status === 503 || res.status === 504)) {
          lastErr = new Error(`Request failed (${res.status})`);
          continue;
        }

        if (!res.ok) {
          recordRequestLatency(Date.now() - t0, false, false);
          if (res.status === 401 && !endpoint.includes('/auth/login')) {
            localStorage.removeItem('logibill_token');
            sessionStorage.removeItem('logibill_token');
            clearAllAppCache();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('auth:unauthorized'));
            }
          }
          let errMsg = `Request failed (${res.status})`;
          let errData: any = null;
          try {
            errData = await res.json();
            errMsg = errData?.error || errData?.message || errMsg;
          } catch {
            // not json
          }
          const apiErr = new Error(errMsg) as Error & { status?: number; data?: any };
          apiErr.status = res.status;
          apiErr.data = errData;
          throw apiErr;
        }

        const data = (await res.json()) as T;
        recordRequestLatency(Date.now() - t0, true, false);
        clearCachedDataFlag();

        if (scopedCacheKey && (cacheTtlMs > 0 || allowOfflineCache)) {
          setCachedEntry(scopedCacheKey, data, cacheTtlMs, res.headers.get('ETag'));
        }
        return data;
      } catch (err: any) {
        if (err?.isCancelled) throw err;
        lastErr = err;
        const netFail = isLikelyNetworkError(err);
        if (!netFail) throw err;
        if (attempt < maxRetries && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          continue;
        }
        recordRequestLatency(Date.now() - t0, false, true);
        if (scopedCacheKey && allowOfflineCache && cached) {
          markUsingCachedData(cached.savedAt);
          return cached.data;
        }
        throw err;
      }
    }
    throw lastErr || new Error('Request failed');
  };

  const p = execute();
  return dedupKey ? setInFlight(dedupKey, p) : p;
}

export const api = {
  getSystemVersion: () =>
    request<{
      name: string;
      version: string;
      builtAt?: string | null;
    }>('/system/version', { cacheKey: 'systemVersion', cacheTtlMs: 300_000, allowOfflineCache: true }),
  getActiveTemplate: (billType: string, forceRefresh = false) =>
    request<any>(`/templates/active/${encodeURIComponent(billType)}`, {
      cacheKey: `template:${billType.toUpperCase()}`,
      cacheTtlMs: 300_000,
      allowOfflineCache: true,
      forceRefresh,
    }),
  getLatestUpdateInfo: () =>
    request<{
      version: string;
      releaseDate?: string | null;
      releaseName?: string;
      releaseNotes?: string;
      fileSize?: number | null;
      hasDesktopInstaller?: boolean;
    }>('/system/updates/latest'),
  getHealth: () =>
    request<{
      status: string;
      version?: string;
      database?: string;
      databaseHealthy?: boolean;
    }>('/health'),

  // Auth
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () => {
    clearAllAppCache();
    return request<{ success: boolean; message: string }>('/auth/logout', {
      method: 'POST',
    });
  },
  getMe: () => request<{ user: User }>('/auth/me'),
  getUsers: () => request<User[]>('/auth/users'),
  createUser: (data: { name: string; email: string; role: string; password: string }) =>
    request<User>('/auth/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateUser: (id: string, data: { name?: string; role?: string; active?: boolean; newPassword?: string }) =>
    request<User>(`/auth/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  // GST
  lookupGSTIN: (gstin: string) =>
    request<GSTVerificationResult>('/gst/lookup', {
      method: 'POST',
      body: JSON.stringify({ gstin }),
    }),

  // Parties
  getParties: (
    search?: string,
    options?: { status?: 'ACTIVE' | 'ARCHIVED' | 'ALL'; includeArchived?: boolean },
    forceRefresh = false
  ) => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (options?.status) params.set('status', options.status);
    if (options?.includeArchived) params.set('includeArchived', 'true');
    const qs = params.toString();
    return request<Party[]>(`/parties${qs ? `?${qs}` : ''}`, {
      cacheKey: search ? undefined : `parties:${qs || 'all'}`,
      cacheTtlMs: search ? 0 : 30_000,
      allowOfflineCache: !search,
      forceRefresh,
    });
  },
  getParty: (id: string) => request<Party>(`/parties/${id}`),
  createParty: (data: Partial<Party>) =>
    request<Party>('/parties', {
      method: 'POST',
      body: JSON.stringify(data),
    }).then((r) => {
      invalidateCachePrefix('parties:');
      invalidateCachePrefix('exporters:');
      invalidateCachePrefix('suggestions');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:parties-updated');
      return r;
    }),
  updateParty: (id: string, data: Partial<Party>) =>
    request<Party>(`/parties/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }).then((r) => {
      invalidateCachePrefix('parties:');
      invalidateCachePrefix('exporters:');
      invalidateCachePrefix('suggestions');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:parties-updated');
      return r;
    }),
  archiveParty: (id: string, reason?: string) =>
    request<{ success: boolean; message: string; party: Party }>(`/parties/${id}/archive`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }).then((r) => {
      invalidateCachePrefix('parties:');
      invalidateCachePrefix('exporters:');
      invalidateCachePrefix('suggestions');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:parties-updated');
      return r;
    }),
  restoreParty: (id: string) =>
    request<{ success: boolean; message: string; party: Party }>(`/parties/${id}/restore`, {
      method: 'POST',
    }).then((r) => {
      invalidateCachePrefix('parties:');
      invalidateCachePrefix('exporters:');
      invalidateCachePrefix('suggestions');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:parties-updated');
      return r;
    }),
  deleteParty: (
    id: string,
    options?: { purgeCancelled?: boolean; confirmPhrase?: string; reason?: string }
  ) => {
    const qs = options?.purgeCancelled ? '?purgeCancelled=true' : '';
    return request<{ success?: boolean; message: string }>(`/parties/${id}${qs}`, {
      method: 'DELETE',
      body: options ? JSON.stringify(options) : undefined,
    }).then((r) => {
      invalidateCachePrefix('parties:');
      invalidateCachePrefix('exporters:');
      invalidateCachePrefix('suggestions');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:parties-updated');
      return r;
    });
  },
  getPartyRates: (id: string) =>
    request<{ partyId: string; partyName: string; hasCustomRates: boolean; rates: any[] }>(`/parties/${id}/rates`),
  updatePartyRates: (id: string, rates: any[]) =>
    request<{ success: boolean; partyId: string; hasCustomRates: boolean; rates: any[] }>(`/parties/${id}/rates`, {
      method: 'PUT',
      body: JSON.stringify({ rates }),
    }).then((r) => {
      invalidateCachePrefix('parties:');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:parties-updated');
      return r;
    }),
  resolvePartyRates: (id: string, billType: string = 'HT', containerCount: number = 1, requestedDescriptions?: string[]) =>
    request<{ partyId: string; containerCount: number; items: any[] }>(`/parties/${id}/resolve-rates`, {
      method: 'POST',
      body: JSON.stringify({ billType, containerCount, requestedDescriptions }),
    }),

  getPartyCharges: (partyId: string, billFormat?: string) =>
    request<PartyCharge[]>(`/parties/${partyId}/charges${billFormat ? `?billFormat=${encodeURIComponent(billFormat)}` : ''}`),
  savePartyCharge: (partyId: string, data: Partial<PartyCharge>) =>
    request<PartyCharge>(`/parties/${partyId}/charges`, {
      method: 'POST',
      body: JSON.stringify(data),
    }).then((r) => {
      invalidateCachePrefix('parties:');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:parties-updated');
      return r;
    }),
  deletePartyCharge: (partyId: string, chargeId: string) =>
    request<{ message: string }>(`/parties/${partyId}/charges/${chargeId}`, { method: 'DELETE' }).then((r) => {
      invalidateCachePrefix('parties:');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:parties-updated');
      return r;
    }),

  // Exporters
  getExporters: (options?: { search?: string; status?: 'ACTIVE' | 'ARCHIVED' | 'ALL'; includeArchived?: boolean; partyId?: string }, forceRefresh = false) => {
    const params = new URLSearchParams();
    if (options?.search) params.set('search', options.search);
    if (options?.status) params.set('status', options.status);
    if (options?.includeArchived) params.set('includeArchived', 'true');
    if (options?.partyId) params.set('partyId', options.partyId);
    const qs = params.toString();
    return request<Exporter[]>(`/exporters${qs ? `?${qs}` : ''}`, {
      cacheKey: options?.search ? undefined : `exporters:${qs || 'all'}`,
      cacheTtlMs: options?.search ? 0 : 60_000,
      allowOfflineCache: !options?.search,
      forceRefresh,
    });
  },
  createExporter: (data: Partial<Exporter>) =>
    request<Exporter>('/exporters', {
      method: 'POST',
      body: JSON.stringify(data),
    }).then((r) => { invalidateCachePrefix('exporters:'); dispatchErpEvent('msk:exporters-updated'); return r; }),
  updateExporter: (id: string, data: Partial<Exporter>) =>
    request<Exporter>(`/exporters/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }).then((r) => { invalidateCachePrefix('exporters:'); dispatchErpEvent('msk:exporters-updated'); return r; }),
  archiveExporter: (id: string) =>
    request<{ success: boolean; message: string; exporter: Exporter }>(`/exporters/${id}/archive`, {
      method: 'POST',
    }).then((r) => { invalidateCachePrefix('exporters:'); dispatchErpEvent('msk:exporters-updated'); return r; }),
  restoreExporter: (id: string) =>
    request<{ success: boolean; message: string; exporter: Exporter }>(`/exporters/${id}/restore`, {
      method: 'POST',
    }).then((r) => { invalidateCachePrefix('exporters:'); dispatchErpEvent('msk:exporters-updated'); return r; }),
  deleteExporter: (id: string) =>
    request<{ message: string }>(`/exporters/${id}`, { method: 'DELETE' }).then((r) => {
      invalidateCachePrefix('exporters:');
      dispatchErpEvent('msk:exporters-updated');
      return r;
    }),

  // Jobs
  getJobs: (
    searchOrParams?: string | { search?: string; status?: string; partyId?: string },
    status?: string,
    partyId?: string
  ) => {
    const params = new URLSearchParams();
    if (typeof searchOrParams === 'object' && searchOrParams !== null) {
      if (searchOrParams.search) params.append('search', searchOrParams.search);
      if (searchOrParams.status) params.append('status', searchOrParams.status);
      if (searchOrParams.partyId) params.append('partyId', searchOrParams.partyId);
    } else if (typeof searchOrParams === 'string' && searchOrParams) {
      params.append('search', searchOrParams);
      if (status) params.append('status', status);
      if (partyId) params.append('partyId', partyId);
    } else {
      if (status) params.append('status', status);
      if (partyId) params.append('partyId', partyId);
    }
    return request<Job[]>(`/jobs?${params.toString()}`);
  },
  getNextJobNumber: (formatType: string = 'FORMAT_1', date?: string) => {
    const params = new URLSearchParams();
    if (formatType) params.append('formatType', formatType);
    if (date) params.append('date', date);
    return request<{ formatType: string; nextNumber: string; financialYear: string; formats?: any }>(
      `/jobs/next-number?${params.toString()}`
    );
  },
  getJob: (id: string) => request<Job>(`/jobs/${id}`),
  createJob: (data: Partial<Job>) =>
    request<Job>('/jobs', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateJob: (id: string, data: Partial<Job>) =>
    request<Job>(`/jobs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteJob: (id: string) =>
    request<{ message: string }>(`/jobs/${id}`, { method: 'DELETE' }),

  // Containers
  getContainers: (search?: string, partyId?: string, status?: string) => {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (partyId) params.append('partyId', partyId);
    if (status) params.append('status', status);
    return request<Container[]>(`/containers?${params.toString()}`);
  },
  getContainer: (id: string) => request<Container>(`/containers/${id}`),
  calculateContainerDates: (data: any) =>
    request<any>('/containers/calculate-dates', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createContainer: (data: Partial<Container>) =>
    request<Container>('/containers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateContainer: (id: string, data: Partial<Container>) =>
    request<Container>(`/containers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteContainer: (id: string) =>
    request<{ message: string }>(`/containers/${id}`, { method: 'DELETE' }),

  // Charges
  getCharges: (activeOnly = false) =>
    request<ChargeMaster[]>(`/charges${activeOnly ? '?activeOnly=true' : ''}`, {
      cacheKey: activeOnly ? 'charges:active' : 'charges:all',
      cacheTtlMs: 300_000,
      allowOfflineCache: true,
    }),
  createCharge: (data: Partial<ChargeMaster>) =>
    request<ChargeMaster>('/charges', {
      method: 'POST',
      body: JSON.stringify(data),
    }).then((r) => { invalidateCachePrefix('charges:'); return r; }),
  updateCharge: (id: string, data: Partial<ChargeMaster>) =>
    request<ChargeMaster>(`/charges/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }).then((r) => { invalidateCachePrefix('charges:'); return r; }),
  deleteCharge: (id: string) =>
    request<{ message: string }>(`/charges/${id}`, { method: 'DELETE' }).then((r) => {
      invalidateCachePrefix('charges:');
      return r;
    }),

  // Invoices
  getNextInvoiceNumber: (billType: string, invoiceDate?: string, subtype?: string) => {
    const params = new URLSearchParams();
    if (billType) params.append('billType', billType);
    if (subtype) params.append('subtype', subtype);
    if (invoiceDate) params.append('invoiceDate', invoiceDate);
    return request<{ nextInvoiceNumber: string }>(`/invoices/next-number?${params.toString()}`);
  },
  getInvoiceSuggestions: () => request<{
    companyConfig: any;
    shippingBills: Array<{ sbNumber: string; sbDate: string; jobNumber?: string; exporterId?: string; exporterName?: string; partyId?: string; partyName?: string; source: string }>;
    chaNames: string[];
    vessels: string[];
    portsOfLoading: string[];
    portsOfDischarge: string[];
    shippingLines: string[];
    billTypeLabels?: string[];
  }>('/invoices/suggestions', {
    cacheKey: 'suggestions',
    cacheTtlMs: 60_000,
    allowOfflineCache: true,
  }),
  getBillTypes: () =>
    request<Array<{ id: string; label: string; normalizedKey: string; isDefault: boolean; isActive: boolean }>>(
      '/invoices/bill-types',
      { cacheKey: 'billTypes', cacheTtlMs: 300_000, allowOfflineCache: true }
    ),
  createBillType: (label: string) =>
    request<{ id: string; label: string; normalizedKey: string; isDefault: boolean; isActive: boolean }>(
      '/invoices/bill-types',
      {
        method: 'POST',
        body: JSON.stringify({ label }),
      }
    ).then((r) => { invalidateCachePrefix('billTypes'); invalidateCachePrefix('suggestions'); return r; }),
  getInvoices: (
    paramsOrStatus?: string | {
      status?: string;
      paymentStatus?: string;
      partyId?: string;
      exporterId?: string;
      search?: string;
      billType?: string;
      financialYear?: string;
      dateFrom?: string;
      dateTo?: string;
      sortBy?: string;
      sortOrder?: string;
      page?: number;
      limit?: number;
      paginate?: boolean;
    },
    partyId?: string,
    search?: string
  ) => {
    const params = new URLSearchParams();
    if (typeof paramsOrStatus === 'object' && paramsOrStatus !== null) {
      Object.entries(paramsOrStatus).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '' && v !== 'ALL') {
          params.append(k, String(v));
        }
      });
      if (paramsOrStatus.paginate) {
        params.append('paginate', 'true');
      }
    } else if (typeof paramsOrStatus === 'string') {
      if (paramsOrStatus && paramsOrStatus !== 'ALL') params.append('status', paramsOrStatus);
      if (partyId) params.append('partyId', partyId);
      if (search) params.append('search', search);
    } else {
      if (partyId) params.append('partyId', partyId);
      if (search) params.append('search', search);
    }
    return request<any>(`/invoices?${params.toString()}`);
  },
  getInvoice: (id: string) => request<Invoice>(`/invoices/${id}`),
  calculateInvoice: (data: any) =>
    request<any>('/invoices/calculate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createInvoice: async (data: any) => {
    const idempotencyKey = data.idempotencyKey || generateIdempotencyKey();
    const isDraft = String(data?.status || 'DRAFT').toUpperCase() === 'DRAFT';

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (isDraft) {
        const queued = await enqueueOfflineDraft({ ...data, status: 'DRAFT' }, idempotencyKey);
        return {
          ...data,
          id: queued.localId,
          invoiceNumber: 'PENDING-SYNC',
          status: 'DRAFT',
          offlineQueued: true,
          localId: queued.localId,
          idempotencyKey,
        } as unknown as Invoice;
      }
      throw new Error(
        'Cannot issue or finalize an invoice while offline. Please reconnect to the internet, or save it as an incomplete Draft instead.'
      );
    }

    try {
      const created = await request<Invoice>('/invoices', {
        method: 'POST',
        timeoutMs: 70000,
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ ...data, idempotencyKey }),
      });
      invalidateCachePrefix('dashboard');
      invalidateCachePrefix('suggestions');
      return created;
    } catch (err: any) {
      if (isLikelyNetworkError(err)) {
        if (isDraft) {
          const queued = await enqueueOfflineDraft({ ...data, status: 'DRAFT' }, idempotencyKey);
          return {
            ...data,
            id: queued.localId,
            invoiceNumber: 'PENDING-SYNC',
            status: 'DRAFT',
            offlineQueued: true,
            localId: queued.localId,
            idempotencyKey,
          } as unknown as Invoice;
        }
        throw new Error(
          'Connection lost before server confirmation. Final invoice issuance cannot be queued offline — please reconnect and check Invoices before retrying.'
        );
      }
      throw err;
    }
  },
  updateInvoice: (id: string, data: any) =>
    request<Invoice>(`/invoices/${id}`, {
      method: 'PUT',
      timeoutMs: 70000,
      body: JSON.stringify(data),
    }).then((r) => {
      invalidateCachePrefix('dashboard');
      invalidateCachePrefix('suggestions');
      invalidateCachePrefix('parties:');
      dispatchErpEvent('msk:invoices-updated');
      return r;
    }),
  correctInvoiceNumber: (
    id: string,
    payload: { newInvoiceNumber: string; reason: string; confirmCorrection: boolean }
  ) =>
    request<{
      success: boolean;
      previousInvoiceNumber: string;
      invoiceNumber: string;
      supersededDocumentCount: number;
      pdfRegenerated: boolean;
      linkedCreditNoteWarning?: string | null;
      invoice: Invoice & { documents?: any[] };
    }>(`/invoices/${id}/correct-number`, {
      method: 'POST',
      timeoutMs: 70000,
      body: JSON.stringify(payload),
    }).then((r) => {
      invalidateCachePrefix('dashboard');
      invalidateCachePrefix('suggestions');
      invalidateCachePrefix('parties:');
      dispatchErpEvent('msk:invoices-updated');
      dispatchErpEvent('msk:payments-updated');
      return r;
    }),
  getInvoiceDocuments: (id: string) =>
    request<Array<{
      id: string;
      fileName: string;
      fileSize: number;
      checksum: string | null;
      createdAt: string;
      superseded: boolean;
      metadata: Record<string, any>;
      fileExists: boolean;
    }>>(`/invoices/${id}/documents`),
  downloadInvoiceDocumentPdf: async (invoiceId: string, docId: string, fileName: string): Promise<void> => {
    const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/invoices/${invoiceId}/documents/${docId}/pdf`, { headers });
    if (!res.ok) {
      let msg = `Failed to download historical PDF (${res.status})`;
      try { const j = await res.json(); if (j?.error) msg = j.error; } catch {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  finalizeInvoice: (id: string) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(
        new Error('Finalizing an invoice allocates a sequential tax invoice number and requires a live server connection.')
      );
    }
    return request<Invoice>(`/invoices/${id}/finalize`, {
      method: 'POST',
      timeoutMs: 70000,
    }).then((r) => { invalidateCachePrefix('dashboard'); invalidateCachePrefix('suggestions'); return r; });
  },
  cancelInvoice: (id: string, reason: string) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('Cancelling or voiding an invoice requires a live server connection.'));
    }
    return request<Invoice>(`/invoices/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }).then((r) => { invalidateCachePrefix('dashboard'); return r; });
  },
  restoreInvoice: (id: string, reason: string) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('Restoring a cancelled invoice requires a live server connection.'));
    }
    return request<Invoice>(`/invoices/${id}/restore`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }).then((r) => { invalidateCachePrefix('dashboard'); return r; });
  },
  deleteInvoice: (id: string) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('Deleting a draft invoice requires a live server connection.'));
    }
    return request<{ success: boolean; message: string }>(`/invoices/${id}`, {
      method: 'DELETE',
    }).then((r) => { invalidateCachePrefix('dashboard'); invalidateCachePrefix('suggestions'); return r; });
  },
  getInvoicePdfUrl: (id: string, templateId?: string, download?: boolean) => {
    const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
    const params = new URLSearchParams();
    if (templateId) params.set('templateId', templateId);
    if (download) params.set('download', '1');
    if (token) params.set('token', token);
    const qs = params.toString();
    return `${API_BASE}/invoices/${id}/pdf${qs ? `?${qs}` : ''}`;
  },
  downloadInvoicePdf: async (id: string, invoiceNumber: string, templateId?: string): Promise<void> => {
    const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
    const params = new URLSearchParams();
    if (templateId) params.set('templateId', templateId);
    params.set('download', '1');
    params.set('_t', String(Date.now()));
    if (token) params.set('token', token);

    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${API_BASE}/invoices/${id}/pdf?${params.toString()}`, {
      headers,
      cache: 'no-store',
    });

    if (!res.ok) {
      let errMessage = 'Failed to download invoice PDF';
      try {
        const data = await res.json();
        if (data.error) errMessage = data.error;
      } catch {
        // ignore
      }
      throw new Error(errMessage);
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const safeNumber = (invoiceNumber || 'Invoice').replace(/[/\\?%*:|"<>]/g, '_');
    const a = document.createElement('a');
    a.href = url;
    a.download = `Invoice_${safeNumber}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },
  openInvoicePdf: async (id: string, invoiceNumber: string, templateId?: string): Promise<{ openedExternally: boolean; filePath?: string }> => {
    const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
    const params = new URLSearchParams();
    if (templateId) params.set('templateId', templateId);
    params.set('_t', String(Date.now()));
    if (token) params.set('token', token);

    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${API_BASE}/invoices/${id}/pdf?${params.toString()}`, {
      headers,
      cache: 'no-store',
    });

    if (!res.ok) {
      let errMessage = 'Failed to generate invoice PDF';
      try {
        const data = await res.json();
        if (data.error) errMessage = data.error;
      } catch {
        // ignore
      }
      throw new Error(errMessage);
    }

    const safeNumber = (invoiceNumber || 'Invoice').replace(/[/\\?%*:|"<>]/g, '_');
    const fileName = `Invoice_${safeNumber}.pdf`;
    const arrayBuffer = await res.arrayBuffer();

    if (typeof window !== 'undefined' && typeof window.electronAPI?.openPdfBuffer === 'function') {
      const opened = await window.electronAPI.openPdfBuffer(new Uint8Array(arrayBuffer), fileName);
      if (!opened?.success) {
        throw new Error(opened?.error || 'Unable to open PDF in the default PDF application.');
      }
      return { openedExternally: true, filePath: opened.filePath };
    }

    const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
    const blobUrl = window.URL.createObjectURL(blob);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60_000);
    return { openedExternally: true };
  },
  // Unified Bill Verification API (Scannable QR Verification)
  verifyBill: (token: string) => request<any>(`/verify-bill/${token}`),
  downloadVerifiedBillPdf: async (token: string, invoiceNumber?: string) => {
    const res = await fetch(`${API_BASE}/verify-bill/${token}/pdf`);
    if (!res.ok) {
      let errMessage = 'Failed to download verified bill PDF.';
      try {
        const data = await res.json();
        if (data.error) errMessage = data.error;
      } catch {
        // ignore
      }
      throw new Error(errMessage);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const safeNumber = (invoiceNumber || 'MSK_Bill').replace(/[/\\?%*:|"<>]/g, '_');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeNumber}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },
  verifyCreditNote: (token: string) => request<any>(`/credit-notes/verify/${token}`),
  verifyInvoice: (token: string) => request<any>(`/invoices/verify/${token}`),
  verifyHtBill: (token: string) => request<any>(`/invoices/verify/${token}`),
  getEmailStatus: () =>
    request<{ configured: boolean; provider: string; fromEmail: string }>('/email/status', {
      cacheKey: 'emailStatus',
      cacheTtlMs: 60_000,
    }),
  sendInvoiceEmail: (id: string, data: { recipientEmail: string; recipientName?: string; ccEmail?: string; subject?: string; customMessage?: string; templateId?: string }) =>
    request<any>(`/invoices/${id}/email`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Payments & Party Outstanding
  getPartyOutstanding: (partyId?: string, status?: string) => {
    const params = new URLSearchParams();
    if (partyId) params.append('partyId', partyId);
    if (status) params.append('status', status);
    return request<PartyOutstandingSummary[]>(`/payments/outstanding?${params.toString()}`);
  },
  getPayments: (partyId?: string, invoiceId?: string, status?: string) => {
    const params = new URLSearchParams();
    if (partyId) params.append('partyId', partyId);
    if (invoiceId) params.append('invoiceId', invoiceId);
    if (status && status !== 'ALL') params.append('status', status);
    return request<Payment[]>(`/payments?${params.toString()}`);
  },
  getPayment: (id: string) => request<any>(`/payments/${id}`),
  recordPayment: (data: {
    partyId?: string;
    invoiceId?: string;
    amount?: number;
    tdsRate?: number;
    tdsAmount?: number;
    paymentDate?: string;
    paymentMode?: string;
    referenceNumber?: string;
    notes?: string;
    isTestRecord?: boolean;
    allocations?: Array<{
      invoiceId: string;
      amount: number;
      tdsRate?: number;
      tdsAmount?: number;
    }>;
  }) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('Recording a payment requires a live server connection and cannot be queued offline.'));
    }
    return request<any>('/payments', {
      method: 'POST',
      body: JSON.stringify(data),
    }).then((r) => { invalidateCachePrefix('dashboard'); invalidateCachePrefix('parties:'); return r; });
  },
  updatePayment: (
    id: string,
    data: {
      paymentDate?: string;
      paymentMode?: string;
      referenceNumber?: string | null;
      notes?: string | null;
    }
  ) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('Updating a payment requires a live server connection.'));
    }
    return request<Payment>(`/payments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }).then((r) => { invalidateCachePrefix('dashboard'); invalidateCachePrefix('parties:'); return r; });
  },
  reversePayment: (id: string, reason: string) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('Reversing a payment requires a live server connection.'));
    }
    return request<any>(`/payments/${id}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }).then((r) => { invalidateCachePrefix('dashboard'); invalidateCachePrefix('parties:'); return r; });
  },
  deletePayment: (id: string, data: { reason: string; confirmPermanentDelete: boolean }) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('Deleting a payment requires a live server connection.'));
    }
    return request<any>(`/payments/${id}`, {
      method: 'DELETE',
      body: JSON.stringify(data),
    }).then((r) => { invalidateCachePrefix('dashboard'); invalidateCachePrefix('parties:'); return r; });
  },

  // Reports & Dashboard
  getDashboardStats: (forceRefresh = false) =>
    request<any>('/reports/dashboard', {
      cacheKey: 'dashboard',
      cacheTtlMs: 20_000,
      allowOfflineCache: true,
      forceRefresh,
    }),
  getPartyBillingReport: () => request<any[]>('/reports/party-billing'),
  getGstReport: () => request<any[]>('/reports/gst'),

  // WhatsApp
  sendWhatsApp: (data: any) =>
    request<any>('/whatsapp/send', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getWhatsAppMessages: () => request<WhatsAppMessage[]>('/whatsapp/messages'),
  getWhatsAppTemplates: () =>
    request<WhatsAppTemplate[]>('/whatsapp/templates', {
      cacheKey: 'whatsappTemplates',
      cacheTtlMs: 300_000,
      allowOfflineCache: true,
    }),
  testWhatsAppConnection: () => request<any>('/whatsapp/test-connection'),

  // Settings
  getSettings: (forceRefresh = false) =>
    request<CompanySettings>('/settings', {
      cacheKey: 'settings',
      cacheTtlMs: 300_000,
      allowOfflineCache: true,
      forceRefresh,
    }),
  updateSettings: (data: Partial<CompanySettings>) =>
    request<CompanySettings>('/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }).then((r) => {
      invalidateCachePrefix('settings');
      invalidateCachePrefix('template:');
      invalidateCachePrefix('dashboard');
      dispatchErpEvent('msk:settings-updated');
      return r;
    }),

  // Global Search (aborts previous in-flight search request)
  search: (query: string) => {
    if (activeSearchController) {
      activeSearchController.abort();
    }
    const ctrl = new AbortController();
    activeSearchController = ctrl;
    return request<{ parties: Party[]; invoices: Invoice[]; containers: Container[]; jobs: Job[] }>(
      `/search?q=${encodeURIComponent(query)}`,
      { signal: ctrl.signal, skipRetry: true, timeoutMs: 12000 }
    );
  },

  // Audit Logs
  getAuditLogs: (entityType?: string, entityId?: string) => {
    const params = new URLSearchParams();
    if (entityType) params.append('entityType', entityType);
    if (entityId) params.append('entityId', entityId);
    return request<AuditLog[]>(`/audit?${params.toString()}`);
  },

  // Operational Data Entry Module (Daily Operational Report & Excel Export)
  getDataEntryReferenceData: () => request<DataEntryReferenceData>('/data-entry/reference-data'),
  getDataEntryOperationalContext: () => request<OperationalContextData>('/data-entry/operational-context'),
  getDataEntryNextNumber: () => request<{ nextNumber: string }>('/data-entry/next-number'),
  exportDataEntriesExcel: async (params: Record<string, string | number> = {}): Promise<{ filename: string; paginationMode: string; rowCount: number }> => {
    const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
    });
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}/data-entry/export-excel?${qs.toString()}`, {
      headers,
    });

    if (!res.ok) {
      let errMessage = 'Failed to export Excel report.';
      try {
        const data = await res.json();
        if (data.error) errMessage = data.error;
      } catch {}
      throw new Error(errMessage);
    }

    const blob = await res.blob();
    const paginationMode = res.headers.get('X-Excel-Pagination') || 'ONE_PAGE_FIT';
    const rowCount = Number(res.headers.get('X-Excel-Rows') || 0);
    const url = window.URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `MSK_Operations_Report_${dateStr}.xlsx`;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    return { filename, paginationMode, rowCount };
  },
  exportDataEntriesOnePageExcel: async (sessionData: {
    partyName?: string;
    jobNumber?: string;
    reportDate?: string;
    cartingRows: any[];
    stuffingRows: any[];
  }): Promise<{ filename: string; paginationMode: string; rowCount: number }> => {
    const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}/data-entry/export-excel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sessionData }),
    });

    if (!res.ok) {
      let errMessage = 'Failed to generate one-page Excel report.';
      try {
        const data = await res.json();
        if (data.error) errMessage = data.error;
      } catch {}
      throw new Error(errMessage);
    }

    const blob = await res.blob();
    const paginationMode = res.headers.get('X-Excel-Pagination') || 'ONE_PAGE_FIT';
    const rowCount = Number(res.headers.get('X-Excel-Rows') || 0);
    const url = window.URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `MSK_Operations_Report_${dateStr}.xlsx`;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    return { filename, paginationMode, rowCount };
  },
  createDataEntry: (data: any) =>
    request<{ success: boolean; message: string; record: DataEntryRecord }>('/data-entry', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getDataEntries: (params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
    });
    return request<{ records: DataEntryRecord[]; total: number; page: number; limit: number; totalPages: number }>(
      `/data-entry?${qs.toString()}`
    );
  },
  getDataEntryById: (id: string) => request<DataEntryRecord>(`/data-entry/${id}`),
  updateDataEntry: (id: string, data: any) =>
    request<{ success: boolean; message: string; record: DataEntryRecord }>(`/data-entry/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteDataEntry: (id: string) =>
    request<{ success: boolean; message: string }>(`/data-entry/${id}`, {
      method: 'DELETE',
    }),
  sendDataEntryEmail: (id: string, data: { recipientEmail: string; customNote?: string }) =>
    request<{ success: boolean; message: string; deliveryDetails: any }>(`/data-entry/${id}/email`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Carting Details Data Entry Module
  getCartingReferenceData: () => request<CartingReferenceData>('/carting-details/reference-data'),
  getNextCartingSrNo: () => request<{ nextSrNo: string; nextSeq: number }>('/carting-details/next-number'),
  getCartingRecords: (params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
    });
    return request<{ records: CartingRecord[]; totalCount: number; page: number; limit: number; totalPages: number }>(
      `/carting-details?${qs.toString()}`
    );
  },
  getCartingRecordById: (id: string) => request<CartingRecord>(`/carting-details/${id}`),
  createCartingRecord: (data: any) =>
    request<{ success: boolean; message: string; record: CartingRecord }>('/carting-details', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCartingRecord: (id: string, data: any) =>
    request<{ success: boolean; message: string; record: CartingRecord }>(`/carting-details/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteCartingRecord: (id: string) =>
    request<{ success: boolean; message: string }>(`/carting-details/${id}`, {
      method: 'DELETE',
    }),
};

// Initialize durable offline DRAFT queue & register idempotent sync uploader
registerDraftSyncHandler(async (draft) => {
  return request<Invoice>('/invoices', {
    method: 'POST',
    timeoutMs: 65000,
    headers: { 'Idempotency-Key': draft.idempotencyKey },
    body: JSON.stringify({ ...draft.payload, status: 'DRAFT', idempotencyKey: draft.idempotencyKey }),
  });
});

if (typeof window !== 'undefined') {
  void initOfflineDrafts().then((list) => {
    if (list.length > 0 && navigator.onLine !== false && getNetworkSnapshot().state !== 'offline') {
      void syncPendingDrafts();
    }
  });
}
