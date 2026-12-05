import { useRef, useEffect, useCallback } from 'react';
import { generateIdempotencyKey } from '../services/api';

/**
 * Maintains a stable idempotencyKey per create attempt across manual retries,
 * blocks synchronous double-clicks, and prevents duplicate POST creation if an
 * invoice was already saved during the current form session.
 */
export function useInvoiceSubmissionGuard(isOpen: boolean, existingInvoiceId?: string | null) {
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>('');
  const createdInvoiceIdRef = useRef<string | null>(existingInvoiceId || null);

  useEffect(() => {
    if (!isOpen) return;
    submittingRef.current = false;
    createdInvoiceIdRef.current = existingInvoiceId || null;
    idempotencyKeyRef.current = existingInvoiceId ? '' : generateIdempotencyKey();
  }, [isOpen, existingInvoiceId]);

  const getSubmissionKey = useCallback(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    return idempotencyKeyRef.current;
  }, []);

  const markSaved = useCallback((savedId?: string) => {
    if (savedId) {
      createdInvoiceIdRef.current = savedId;
    }
    idempotencyKeyRef.current = '';
  }, []);

  return {
    submittingRef,
    createdInvoiceIdRef,
    getSubmissionKey,
    markSaved,
  };
}
