import React, { useState, useEffect, useMemo, useCallback, Suspense, lazy } from 'react';
import {
  FileText,
  Search,
  Plus,
  Eye,
  Edit,
  Download,
  Printer,
  Mail,
  Copy,
  XCircle,
  Filter,
  Loader2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Box,
  Receipt,
  Truck,
  Ship,
  Calendar,
  RotateCcw,
  RefreshCw,
  Trash2,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  DollarSign,
  Layers,
  ArrowUpDown,
  Building2,
  Save,
  X,
  ShieldAlert,
  ExternalLink,
  Hash,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Invoice, BillType } from '../types/index';
import { CorrectInvoiceNumberModal } from '../components/invoice/CorrectInvoiceNumberModal';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';
import { EmailSendModal } from '../components/email/EmailSendModal';
import { formatCurrencyWithSymbol } from '../utils/currency';
import { resolveInvoiceFormat, isProformoBillRecord } from '../utils/invoiceFormat';

const HtBillForm = lazy(() => import('../components/ht-bill/HtBillForm').then((m) => ({ default: m.HtBillForm })));
const EmptyContainerForm = lazy(() => import('../components/empty-container/EmptyContainerForm').then((m) => ({ default: m.EmptyContainerForm })));
const ClearanceBillForm = lazy(() => import('../components/clearance-bill/ClearanceBillForm').then((m) => ({ default: m.ClearanceBillForm })));
const TaxInvoiceForm = lazy(() => import('../components/invoice/TaxInvoiceForm').then((m) => ({ default: m.TaxInvoiceForm })));

interface InvoicesPageProps {
  onCreateInvoice: (billType?: BillType | 'STANDARD') => void;
  onViewInvoice: (id: string) => void;
  onPrintInvoice: (inv: Invoice) => void;
  refreshTrigger?: number;
}

export const InvoicesPage: React.FC<InvoicesPageProps> = ({
  onCreateInvoice,
  onViewInvoice,
  onPrintInvoice,
  refreshTrigger = 0,
}) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canVoidInvoice = user?.role === 'ADMIN' || user?.role === 'ACCOUNT_MANAGER';
  const canFinalizeOrCreate = user?.role === 'ADMIN' || user?.role === 'ACCOUNT_MANAGER' || user?.role === 'BILLING';

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Void / Restore / Delete Modal State (Replaces unsupported Electron window.prompt/confirm)
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  const [restoreTarget, setRestoreTarget] = useState<Invoice | null>(null);
  const [restoreReason, setRestoreReason] = useState('');
  const [restoreSubmitting, setRestoreSubmitting] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Filters State
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('ALL');
  const [financialYearFilter, setFinancialYearFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Sorting State
  const [sortBy, setSortBy] = useState<string>('invoiceDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);

  // Active downloading / opening invoice IDs to show spinner per row
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [openingPdfId, setOpeningPdfId] = useState<string | null>(null);

  // Email Modal State
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [selectedInvoiceForEmail, setSelectedInvoiceForEmail] = useState<Invoice | null>(null);

  // Edit Invoice Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [editInvoiceDate, setEditInvoiceDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editConsigneeName, setEditConsigneeName] = useState('');
  const [editConsigneeAddress, setEditConsigneeAddress] = useState('');
  const [editSbNumbers, setEditSbNumbers] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editTerms, setEditTerms] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editingFullHt, setEditingFullHt] = useState<Invoice | null>(null);
  const [editingFullEc, setEditingFullEc] = useState<Invoice | null>(null);
  const [editingFullClearance, setEditingFullClearance] = useState<Invoice | null>(null);
  const [editingFullTaxInvoice, setEditingFullTaxInvoice] = useState<Invoice | null>(null);
  const [correctingInvoiceNoTarget, setCorrectingInvoiceNoTarget] = useState<Invoice | null>(null);

  // Debounce search input by 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Query Invoices from Database API with Server-Side Filters
  const fetchInvoices = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await api.getInvoices({
        status: statusFilter,
        paymentStatus: paymentStatusFilter,
        billType: typeFilter,
        financialYear: financialYearFilter,
        search: debouncedSearch,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sortBy,
        sortOrder,
        page: currentPage,
        limit: itemsPerPage,
        paginate: true,
      });

      if (res && res.invoices) {
        setInvoices(res.invoices);
        setTotalCount(res.totalCount || res.invoices.length);
        setTotalPages(res.totalPages || Math.ceil((res.totalCount || res.invoices.length) / itemsPerPage) || 1);
      } else if (Array.isArray(res)) {
        setInvoices(res);
        setTotalCount(res.length);
        setTotalPages(Math.ceil(res.length / itemsPerPage) || 1);
      } else {
        setInvoices([]);
        setTotalCount(0);
        setTotalPages(1);
      }
    } catch (e) {
      console.error('Error fetching invoices from database:', e);
      setInvoices([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    statusFilter,
    paymentStatusFilter,
    typeFilter,
    financialYearFilter,
    debouncedSearch,
    dateFrom,
    dateTo,
    sortBy,
    sortOrder,
    currentPage,
    itemsPerPage,
  ]);

  // Fetch when filters, sort, page, or external trigger changes
  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices, refreshTrigger]);

  useEffect(() => {
    const refreshHandler = () => fetchInvoices(true);
    window.addEventListener('msk:payments-updated', refreshHandler);
    return () => window.removeEventListener('msk:payments-updated', refreshHandler);
  }, [fetchInvoices]);

  const handleOpenEmail = (inv: Invoice) => {
    setSelectedInvoiceForEmail(inv);
    setEmailModalOpen(true);
  };

  const handleOpenEdit = async (inv: Invoice) => {
    if (inv.status === 'CANCELLED') {
      setFeedbackBanner({
        type: 'error',
        text: `Invoice ${inv.invoiceNumber} is voided/cancelled and cannot be edited.`,
      });
      return;
    }
    if (inv.status === 'FINALIZED' && !isAdmin) {
      setFeedbackBanner({
        type: 'error',
        text: `Invoice ${inv.invoiceNumber} is finalized and requires Admin authorization to modify.`,
      });
      return;
    }
    if (inv.billType === 'HT_BILL' || isProformoBillRecord(inv)) {
      try {
        const full = await api.getInvoice(inv.id);
        setEditingFullHt(full);
      } catch {
        setEditingFullHt(inv);
      }
      return;
    }
    if (inv.billType === 'CLEARANCE_BILL') {
      try {
        const full = await api.getInvoice(inv.id);
        setEditingFullClearance(full);
      } catch {
        setEditingFullClearance(inv);
      }
      return;
    }
    if (inv.billType === 'EMPTY_CONTAINER') {
      try {
        const full = await api.getInvoice(inv.id);
        setEditingFullEc(full);
      } catch {
        setEditingFullEc(inv);
      }
      return;
    }
    if (inv.billType === 'TAX_INVOICE' || inv.billType === 'STANDARD' || !inv.billType) {
      try {
        const full = await api.getInvoice(inv.id);
        setEditingFullTaxInvoice(full);
      } catch {
        setEditingFullTaxInvoice(inv);
      }
      return;
    }
    setEditingInvoice(inv);
    setEditInvoiceDate(inv.invoiceDate ? new Date(inv.invoiceDate).toISOString().split('T')[0] : '');
    setEditDueDate(inv.dueDate ? new Date(inv.dueDate).toISOString().split('T')[0] : '');
    setEditConsigneeName(inv.consigneeName || '');
    setEditConsigneeAddress(inv.consigneeAddress || '');
    setEditSbNumbers(inv.sbNumbers || '');
    setEditNotes(inv.notes || '');
    setEditTerms(inv.terms || '');
    setEditError(null);
    setEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvoice) return;
    setSavingEdit(true);
    setEditError(null);

    try {
      await api.updateInvoice(editingInvoice.id, {
        invoiceDate: editInvoiceDate ? new Date(editInvoiceDate).toISOString() : undefined,
        dueDate: editDueDate ? new Date(editDueDate).toISOString() : undefined,
        consigneeName: editConsigneeName.trim() || null,
        consigneeAddress: editConsigneeAddress.trim() || null,
        sbNumbers: editSbNumbers.trim() || null,
        notes: editNotes.trim() || null,
        terms: editTerms.trim() || null,
      });

      setEditModalOpen(false);
      setEditingInvoice(null);
      await fetchInvoices(true);
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
    } catch (err: any) {
      setEditError(err.message || 'Failed to update invoice.');
    } finally {
      setSavingEdit(false);
    }
  };

  const openCancelModal = (inv: Invoice) => {
    if (!canVoidInvoice) {
      setFeedbackBanner({
        type: 'error',
        text: 'Only Admin or Account Manager roles are permitted to void/cancel invoices.',
      });
      return;
    }
    if (inv.status === 'CANCELLED') {
      setFeedbackBanner({ type: 'error', text: `Invoice ${inv.invoiceNumber} is already voided.` });
      return;
    }
    if ((inv.paidAmount || 0) > 0) {
      setFeedbackBanner({
        type: 'error',
        text: `Cannot void ${inv.invoiceNumber} because payments are already recorded against it.`,
      });
      return;
    }
    setVoidTarget(inv);
    setVoidReason('');
    setVoidError(null);
  };

  const submitCancelInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    const trimmed = voidReason.trim();
    if (trimmed.length < 3) {
      setVoidError('Please enter a clear cancellation reason (minimum 3 characters).');
      return;
    }
    setVoidSubmitting(true);
    setVoidError(null);
    try {
      await api.cancelInvoice(voidTarget.id, trimmed);
      const invNo = voidTarget.invoiceNumber;
      setVoidTarget(null);
      setVoidReason('');
      await fetchInvoices(true);
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
      setFeedbackBanner({
        type: 'success',
        text: `Invoice ${invNo} voided / cancelled cleanly and recorded in audit logs.`,
      });
    } catch (err: any) {
      setVoidError(err?.message || 'Failed to void invoice.');
    } finally {
      setVoidSubmitting(false);
    }
  };

  const openRestoreModal = (inv: Invoice) => {
    if (!isAdmin) return;
    setRestoreTarget(inv);
    setRestoreReason('');
    setRestoreError(null);
  };

  const submitRestoreInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreTarget) return;
    const trimmed = restoreReason.trim();
    if (trimmed.length < 3) {
      setRestoreError('Please provide an Admin reason (minimum 3 characters) to restore this voided invoice.');
      return;
    }
    setRestoreSubmitting(true);
    setRestoreError(null);
    try {
      await api.restoreInvoice(restoreTarget.id, trimmed);
      const invNo = restoreTarget.invoiceNumber;
      setRestoreTarget(null);
      setRestoreReason('');
      await fetchInvoices(true);
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
      setFeedbackBanner({
        type: 'success',
        text: `Voided invoice ${invNo} restored cleanly and logged in audit trail.`,
      });
    } catch (err: any) {
      setRestoreError(err?.message || 'Failed to restore invoice.');
    } finally {
      setRestoreSubmitting(false);
    }
  };

  const openDeleteModal = (inv: Invoice) => {
    if (!canFinalizeOrCreate) {
      setFeedbackBanner({
        type: 'error',
        text: 'You do not have permission to delete draft invoices.',
      });
      return;
    }
    if (inv.status !== 'DRAFT') {
      setFeedbackBanner({
        type: 'error',
        text: `Issued invoice ${inv.invoiceNumber} (${inv.status}) cannot be permanently deleted. Use Void / Cancel to preserve the audit trail.`,
      });
      return;
    }
    setDeleteTarget(inv);
    setDeleteError(null);
  };

  const submitDeleteInvoice = async () => {
    if (!deleteTarget) return;
    setDeleteSubmitting(true);
    setDeleteError(null);
    try {
      await api.deleteInvoice(deleteTarget.id);
      const invNo = deleteTarget.invoiceNumber;
      setDeleteTarget(null);
      await fetchInvoices(true);
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
      setFeedbackBanner({
        type: 'success',
        text: `Invoice ${invNo} deleted successfully.`,
      });
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete invoice.');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const handleDownloadPdf = async (inv: Invoice) => {
    if (downloadingId) return;
    setDownloadingId(inv.id);
    try {
      await api.downloadInvoicePdf(inv.id, inv.invoiceNumber);
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err.message || 'Failed to download invoice PDF.' });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleOpenPdf = async (inv: Invoice) => {
    if (openingPdfId) return;
    setOpeningPdfId(inv.id);
    try {
      await api.openInvoicePdf(inv.id, inv.invoiceNumber);
      setFeedbackBanner({
        type: 'success',
        text: `Opened latest generated PDF for ${inv.invoiceNumber} in your PDF viewer.`,
      });
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err.message || 'Failed to open invoice PDF.' });
    } finally {
      setOpeningPdfId(null);
    }
  };

  const handleDuplicateInvoice = async (inv: Invoice) => {
    try {
      const full = await api.getInvoice(inv.id);
      const payload = {
        partyId: full.partyId,
        exporterId: full.exporterId,
        jobId: full.jobId,
        billType: full.billType,
        sbNumbers: full.sbNumbers,
        consigneeName: full.consigneeName,
        consigneeAddress: full.consigneeAddress,
        items: full.items?.map((item) => ({
          description: item.description,
          hsnSacCode: item.hsnSacCode,
          quantity: item.quantity,
          unit: item.unit,
          rate: item.rate,
          discount: item.discount,
        })),
        containers: full.containers?.map((c) => ({
          containerNumber: c.containerNumber,
          size: c.size,
          type: c.type,
          emptyGroundDays: c.emptyGroundDays,
          loadedGroundDays: c.loadedGroundDays,
        })),
        waraiInsertAfter: full.waraiInsertAfter,
        waraiVehicles: full.waraiVehicles?.map((w) => ({
          srNo: w.srNo,
          vehicleNumber: w.vehicleNumber,
          capacity: w.capacity,
          hsnSacCode: w.hsnSacCode,
          quantity: w.quantity,
          rate: w.rate,
          amount: w.amount,
        })),
        currency: full.currency || 'INR',
        status: 'DRAFT',
      };
      await api.createInvoice(payload);
      await fetchInvoices(true);
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
      setFeedbackBanner({ type: 'success', text: `Invoice ${inv.invoiceNumber} duplicated as a new DRAFT.` });
    } catch (e: any) {
      setFeedbackBanner({ type: 'error', text: e.message || 'Failed to duplicate invoice.' });
    }
  };

  const handleResetFilters = () => {
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setPaymentStatusFilter('ALL');
    setFinancialYearFilter('ALL');
    setSearch('');
    setDebouncedSearch('');
    setDateFrom('');
    setDateTo('');
    setSortBy('invoiceDate');
    setSortOrder('desc');
    setCurrentPage(1);
  };

  // Summary Metrics of Active (non-cancelled) Invoices on current page
  const totalBilled = useMemo(
    () => invoices.filter((inv) => inv.status !== 'CANCELLED').reduce((sum, inv) => sum + (inv.grandTotal || 0), 0),
    [invoices]
  );
  const totalOutstanding = useMemo(
    () => invoices.filter((inv) => inv.status !== 'CANCELLED').reduce((sum, inv) => sum + (inv.balanceAmount || 0), 0),
    [invoices]
  );
  const totalPaid = useMemo(
    () => invoices.filter((inv) => inv.status !== 'CANCELLED').reduce((sum, inv) => sum + (inv.paidAmount || 0), 0),
    [invoices]
  );

  const billFormats = [
    {
      id: 'STANDARD' as const,
      name: 'Standard Tax Invoice',
      tag: 'Tax Invoice',
      description: 'Container & particulars billing table, GST breakdown, and bank remittance details',
      icon: FileText,
      accent: 'border-l-red-600 hover:border-red-600',
      badgeBg: 'bg-red-50 text-red-700 border-red-200',
    },
    {
      id: 'EMPTY_CONTAINER' as const,
      name: 'Empty Container Bill',
      tag: 'Empty Yard',
      description: 'Container movement, yard positioning, lift-on/off & equipment drayage',
      icon: Box,
      accent: 'border-l-teal-600 hover:border-teal-600',
      badgeBg: 'bg-teal-50 text-teal-800 border-teal-200',
    },
    {
      id: 'CREDIT_NOTE' as const,
      name: 'Credit Note',
      tag: 'Credit Note',
      description: 'Rate adjustments, discount allowances, billing revisions & tax credits',
      icon: Receipt,
      accent: 'border-l-purple-600 hover:border-purple-600',
      badgeBg: 'bg-purple-50 text-purple-700 border-purple-200',
    },
    {
      id: 'HT_BILL' as const,
      name: 'H & T Bill',
      tag: 'Haulage',
      description: 'Haulage, local transport carting, stuffed trailer freight & road dispatch',
      icon: Truck,
      accent: 'border-l-amber-600 hover:border-amber-600',
      badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    {
      id: 'FORWARDING' as const,
      name: 'Forwarding Bill',
      tag: 'Forwarding',
      description: 'Freight forwarding, liner charges, ocean BL documentation & agency handling',
      icon: Ship,
      accent: 'border-l-blue-600 hover:border-blue-600',
      badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    {
      id: 'CLEARANCE_BILL' as const,
      name: 'Clearance Bill',
      tag: 'Clearance',
      description: 'Customs clearance tax invoice with shipment/SB details, FX currency & GST summary',
      icon: FileText,
      accent: 'border-l-indigo-600 hover:border-indigo-600',
      badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    },
  ];

  const getFormatBadge = (inv: Invoice) => {
    const fmt = resolveInvoiceFormat(inv);
    switch (fmt.key) {
      case 'EMPTY_CONTAINER':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-teal-100 text-teal-800 border border-teal-200 whitespace-nowrap">
            <Box className="w-2.5 h-2.5 shrink-0" /> {fmt.label}
          </span>
        );
      case 'CREDIT_NOTE':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-purple-100 text-purple-800 border border-purple-200 whitespace-nowrap">
            <Receipt className="w-2.5 h-2.5 shrink-0" /> {fmt.label}
          </span>
        );
      case 'HT_BILL':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
            <Truck className="w-2.5 h-2.5 shrink-0" /> {fmt.label}
          </span>
        );
      case 'PERFORMO':
        return (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-orange-100 text-orange-800 border border-orange-200 whitespace-nowrap"
            title="H&T Subtype: Performo / Proformo Bill"
          >
            <FileText className="w-2.5 h-2.5 shrink-0" /> {fmt.label}
          </span>
        );
      case 'FORWARDING':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-100 text-blue-800 border border-blue-200 whitespace-nowrap">
            <Ship className="w-2.5 h-2.5 shrink-0" /> {fmt.label}
          </span>
        );
      case 'CLEARANCE_BILL':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-indigo-100 text-indigo-800 border border-indigo-200 whitespace-nowrap">
            <FileText className="w-2.5 h-2.5 shrink-0" /> {fmt.label}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-red-100 text-red-800 border border-red-200 whitespace-nowrap">
            <FileText className="w-2.5 h-2.5 shrink-0" /> {fmt.label}
          </span>
        );
    }
  };

  const getPaymentStatusBadge = (inv: Invoice) => {
    if (inv.status === 'CANCELLED') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-bold bg-slate-100 text-slate-500 border border-slate-200 line-through">
          VOID
        </span>
      );
    }
    const balance = inv.balanceAmount || 0;
    const paid = inv.paidAmount || 0;
    const total = inv.grandTotal || 0;
    const isOverdue = inv.dueDate && new Date(inv.dueDate) < new Date() && balance > 0.01;

    if (balance <= 0.01 && total > 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> PAID
        </span>
      );
    }
    if (paid > 0 && balance > 0.01) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
          <Clock className="w-3 h-3 text-amber-600" /> PARTIAL
        </span>
      );
    }
    if (isOverdue) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
          <AlertCircle className="w-3 h-3 text-rose-600" /> OVERDUE
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold bg-red-50 text-red-700 border border-red-200">
        UNPAID
      </span>
    );
  };

  return (
    <div className="space-y-5 max-w-full">
      {/* ========================================================
          1. PAGE HEADER
          ======================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shadow-md shadow-red-900/20 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  Invoice & Billing Master
                </h1>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black bg-red-50 text-red-600 border border-red-200">
                  {totalCount} Total Bills
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Centralized register for Tax Invoices, Empty Container, Credit Notes, H&T, Forwarding, and Clearance Bills.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => fetchInvoices(true)}
            disabled={refreshing || loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
            title="Refresh database records"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${refreshing ? 'animate-spin text-red-600' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div
          data-testid="invoices-feedback-banner"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${feedbackBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="p-1 rounded hover:bg-black/5 shrink-0 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ========================================================
          2. BILL FORMAT SELECTION CARDS
          ======================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3">
        {billFormats.map((fmt) => {
          const Icon = fmt.icon;
          const isCurrentFilter = typeFilter === fmt.id;
          return (
            <div
              key={fmt.id}
              className={`bg-white rounded-xl border p-3.5 shadow-2xs transition-all flex flex-col justify-between border-l-4 ${fmt.accent} ${isCurrentFilter ? 'ring-2 ring-red-500/20 bg-slate-50/60' : 'hover:shadow-xs'
                }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <Icon className="w-4 h-4 text-slate-700" />
                    <span className="font-bold text-xs text-slate-900 tracking-tight">{fmt.name}</span>
                  </div>
                  <span className={`text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded border ${fmt.badgeBg}`}>
                    {fmt.tag}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                  {fmt.description}
                </p>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  onClick={() => {
                    setTypeFilter(typeFilter === fmt.id ? 'ALL' : fmt.id);
                    setCurrentPage(1);
                  }}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  {isCurrentFilter ? 'Show All' : 'Filter View'}
                </button>
                <button
                  onClick={() => onCreateInvoice(fmt.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-red-600 text-white font-bold text-[10.5px] transition-colors cursor-pointer shadow-2xs"
                >
                  <Plus className="w-3 h-3" /> Create
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* ========================================================
          3. SUMMARY METRIC STRIP
          ======================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Total Invoiced (Page)</span>
          <p className="text-xl font-black text-slate-900 mt-0.5">{formatCurrencyWithSymbol(totalBilled, 'INR')}</p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">Total Received</span>
          <p className="text-xl font-black text-emerald-600 mt-0.5">{formatCurrencyWithSymbol(totalPaid, 'INR')}</p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block">Outstanding Balance</span>
          <p className="text-xl font-black text-rose-600 mt-0.5">{formatCurrencyWithSymbol(totalOutstanding, 'INR')}</p>
        </div>
      </div>

      {/* ========================================================
          4. SEARCH & FILTER CONTROLS TOOLBAR
          ======================================================== */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs space-y-3">
        {/* Bill Type Tab Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <span className="text-slate-400 font-bold text-[11px] uppercase mr-1 shrink-0">Format:</span>
          {[
            { id: 'ALL', label: 'All Formats' },
            { id: 'STANDARD', label: 'Tax Invoices' },
            { id: 'EMPTY_CONTAINER', label: 'Empty Container' },
            { id: 'CREDIT_NOTE', label: 'Credit Notes' },
            { id: 'HT_BILL', label: 'H & T Bills' },
            { id: 'PROFORMA', label: 'Performo Bills' },
            { id: 'FORWARDING', label: 'Forwarding' },
            { id: 'CLEARANCE_BILL', label: 'Clearance Bills' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setTypeFilter(tab.id);
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${typeFilter === tab.id
                  ? 'bg-red-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search, Status, Financial Year & Date Range Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100 items-center">
          {/* Global Search Input */}
          <div className="relative lg:col-span-4">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Invoice #, Party, Exporter, Container, Job #..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 focus:bg-white text-slate-900 placeholder-slate-400 font-medium"
            />
          </div>

          {/* Invoice Document Status Filter */}
          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter by invoice status"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 font-medium text-slate-700"
            >
              <option value="ALL">Status: All</option>
              <option value="DRAFT">Draft</option>
              <option value="FINALIZED">Finalized</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          {/* Payment Status Filter */}
          <div className="lg:col-span-2">
            <select
              value={paymentStatusFilter}
              onChange={(e) => {
                setPaymentStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter by payment status"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 font-medium text-slate-700"
            >
              <option value="ALL">Payment: All</option>
              <option value="PAID">Paid in Full</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="UNPAID">Unpaid</option>
              <option value="OVERDUE">Overdue</option>
            </select>
          </div>

          {/* Financial Year Filter */}
          <div className="lg:col-span-2">
            <select
              value={financialYearFilter}
              onChange={(e) => {
                setFinancialYearFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter by financial year"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 font-medium text-slate-700"
            >
              <option value="ALL">Financial Year: All</option>
              <option value="2026-27">FY 2026-27</option>
              <option value="2025-26">FY 2025-26</option>
              <option value="2024-25">FY 2024-25</option>
            </select>
          </div>

          {/* Sorting Dropdown */}
          <div className="lg:col-span-2">
            <select
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [f, o] = e.target.value.split(':');
                setSortBy(f);
                setSortOrder(o as 'asc' | 'desc');
                setCurrentPage(1);
              }}
              aria-label="Sort invoices by"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 font-medium text-slate-700"
            >
              <option value="invoiceDate:desc">Date: Newest First</option>
              <option value="invoiceDate:asc">Date: Oldest First</option>
              <option value="grandTotal:desc">Total: Highest First</option>
              <option value="grandTotal:asc">Total: Lowest First</option>
              <option value="balanceAmount:desc">Balance: Highest First</option>
              <option value="invoiceNumber:asc">Invoice No: A to Z</option>
            </select>
          </div>
        </div>

        {/* Date Pickers Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 font-semibold text-[11px]">Date Range:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter from invoice date"
              className="px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none text-slate-700"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter to invoice date"
              className="px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none text-slate-700"
            />
          </div>

          {(typeFilter !== 'ALL' ||
            statusFilter !== 'ALL' ||
            paymentStatusFilter !== 'ALL' ||
            financialYearFilter !== 'ALL' ||
            search !== '' ||
            dateFrom !== '' ||
            dateTo !== '') && (
              <button
                onClick={handleResetFilters}
                className="flex items-center gap-1 text-[11px] font-bold text-red-600 hover:text-red-700 hover:underline transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset All Filters
              </button>
            )}
        </div>
      </div>

      {/* ========================================================
          5. RESPONSIVE INVOICE REGISTER (ZERO HORIZONTAL OVERFLOW)
          ======================================================== */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="text-center py-16 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-red-600" />
            <span className="font-medium text-xs">Loading official invoices from database...</span>
          </div>
        ) : invoices.length === 0 ? (
          <div className="text-center py-16 text-slate-400 px-4">
            <AlertCircle className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            <p className="font-bold text-slate-700 text-sm">No Invoices Found</p>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              No invoices matched your current search and filter criteria. You can create a new invoice or reset filters.
            </p>
            <button
              onClick={handleResetFilters}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Filters
            </button>
          </div>
        ) : (
          <>
            {/* Mobile & Tablet Cards (< 1280px: 360px, 390px, 768px, 1024px) */}
            <div className="xl:hidden divide-y divide-slate-200/80" data-testid="invoice-register-cards">
              {invoices.map((inv) => {
                const paid = inv.paidAmount || 0;
                const balance = inv.balanceAmount || 0;
                const isDownloading = downloadingId === inv.id;
                const isOpeningPdf = openingPdfId === inv.id;
                const partyName = inv.party?.legalName || inv.billToName || 'Direct Customer';
                const gstin = inv.party?.gstin || inv.billToGstin || 'URP';
                const exporterName = inv.exporter?.name || '';
                const jobNumber = inv.job?.jobNumber || '';
                const containersList = inv.containers || [];
                const isCancelled = inv.status === 'CANCELLED';
                const canEdit = !isCancelled && (inv.status !== 'FINALIZED' || isAdmin);
                const canVoid = canVoidInvoice && !isCancelled && paid <= 0;

                return (
                  <div key={inv.id} className="p-3.5 sm:p-4 space-y-3 hover:bg-slate-50/70 transition-colors">
                    {/* Header: Number, Type & Status */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv.id)}
                          className="font-mono font-bold text-sm text-red-700 hover:underline text-left cursor-pointer"
                        >
                          {inv.invoiceNumber}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {getFormatBadge(inv)}
                          <span className="text-[11px] text-slate-500 font-medium">
                            {new Date(inv.invoiceDate).toLocaleDateString('en-IN')}
                          </span>
                          {inv.dueDate && (
                            <span className="text-[10.5px] text-slate-400">
                              (Due {new Date(inv.dueDate).toLocaleDateString('en-IN')})
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {getPaymentStatusBadge(inv)}
                        <Badge
                          variant={
                            inv.status === 'FINALIZED'
                              ? 'blue'
                              : inv.status === 'DRAFT'
                                ? 'slate'
                                : isCancelled
                                  ? 'red'
                                  : 'slate'
                          }
                        >
                          {inv.status}
                        </Badge>
                      </div>
                    </div>

                    {/* Customer, GSTIN & Shipment Context */}
                    <div className="bg-slate-50/90 rounded-lg p-2.5 border border-slate-200/70 space-y-1 text-xs">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <span className="font-bold text-slate-900 break-words">{partyName}</span>
                        <span className="font-mono text-[10.5px] text-slate-600">{gstin}</span>
                      </div>
                      {(exporterName || jobNumber || containersList.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10.5px] text-slate-600">
                          {exporterName && (
                            <span className="truncate max-w-full">
                              <strong>Exp:</strong> {exporterName}
                            </span>
                          )}
                          {jobNumber && (
                            <span className="inline-flex items-center gap-1 font-mono font-semibold bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                              <Ship className="w-2.5 h-2.5 text-slate-500" />
                              {jobNumber}
                            </span>
                          )}
                          {containersList.slice(0, 2).map((c, idx) => (
                            <span
                              key={idx}
                              className="font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-700"
                            >
                              {c.containerNumber}
                            </span>
                          ))}
                          {containersList.length > 2 && (
                            <span className="font-bold text-slate-500">+{containersList.length - 2} more</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Financial Summary Tiles (No Clipped Amounts) */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                      <div className="bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200/70">
                        <span className="text-[10px] text-slate-400 font-bold uppercase block">Taxable</span>
                        <span className="font-semibold text-slate-800">{formatCurrencyWithSymbol(inv.taxableAmount || 0, inv.currency)}</span>
                      </div>
                      <div className="bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200/70">
                        <span className="text-[10px] text-slate-400 font-bold uppercase block">GST</span>
                        <span className="font-semibold text-slate-800">{formatCurrencyWithSymbol(inv.totalGst || 0, inv.currency)}</span>
                      </div>
                      <div className="bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200/70">
                        <span className="text-[10px] text-slate-400 font-bold uppercase block">Total</span>
                        <span className="font-black text-slate-900">{formatCurrencyWithSymbol(inv.grandTotal, inv.currency)}</span>
                      </div>
                      <div className="bg-emerald-50/60 px-2.5 py-1.5 rounded-lg border border-emerald-200/70">
                        <span className="text-[10px] text-emerald-700 font-bold uppercase block">Paid</span>
                        <span className="font-bold text-emerald-700">{formatCurrencyWithSymbol(paid, inv.currency)}</span>
                      </div>
                      <div className="col-span-2 sm:col-span-1 bg-rose-50/50 px-2.5 py-1.5 rounded-lg border border-rose-200/70">
                        <span className="text-[10px] text-rose-700 font-bold uppercase block">Outstanding</span>
                        <span className={`font-black ${balance > 0.01 ? 'text-rose-600' : 'text-slate-400'}`}>
                          {formatCurrencyWithSymbol(balance, inv.currency)}
                        </span>
                      </div>
                    </div>

                    {/* Accessible Wrapped Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onViewInvoice(inv.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintInvoice(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Print
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(inv)}
                        disabled={isDownloading}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-red-600" /> : <Download className="w-3.5 h-3.5" />} PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPdf(inv)}
                        disabled={isOpeningPdf}
                        data-testid={`open-pdf-card-btn-${inv.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isOpeningPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" /> : <ExternalLink className="w-3.5 h-3.5" />} Open PDF
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" /> Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenEmail(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" /> Email
                      </button>
                      {canFinalizeOrCreate && (
                        <button
                          type="button"
                          onClick={() => handleDuplicateInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-[11px] font-semibold cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" /> Copy
                        </button>
                      )}
                      {canVoidInvoice && !isCancelled && (
                        <button
                          type="button"
                          onClick={() => openCancelModal(inv)}
                          disabled={!canVoid}
                          title={canVoid ? 'Void / Cancel Invoice' : 'Cannot void invoice with recorded payments'}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Void
                        </button>
                      )}
                      {isAdmin && isCancelled && (
                        <button
                          type="button"
                          onClick={() => openRestoreModal(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Restore
                        </button>
                      )}
                      {canFinalizeOrCreate && inv.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => openDeleteModal(inv)}
                          data-testid={`delete-draft-card-btn-${inv.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete Draft
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Compact Structured Table (>= 1280px, fits cleanly within viewport width) */}
            <div className="hidden xl:block overflow-x-auto" data-testid="invoice-register-table-wrap">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200/80">
                  <tr>
                    <th className="py-3 px-3">Invoice / Bill No &amp; Format</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">Date</th>
                    <th className="py-3 px-2.5">Party (Bill To), Exporter &amp; Job</th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap">Taxable &amp; GST</th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap">Total / Paid / Bal</th>
                    <th className="py-3 px-2.5 text-center whitespace-nowrap">Status</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.map((inv) => {
                    const paid = inv.paidAmount || 0;
                    const balance = inv.balanceAmount || 0;
                    const isDownloading = downloadingId === inv.id;
                    const isOpeningPdf = openingPdfId === inv.id;
                    const partyName = inv.party?.legalName || inv.billToName || 'Direct Customer';
                    const gstin = inv.party?.gstin || inv.billToGstin || 'URP';
                    const exporterName = inv.exporter?.name || '';
                    const jobNumber = inv.job?.jobNumber || '';
                    const containersList = inv.containers || [];
                    const isCancelled = inv.status === 'CANCELLED';
                    const canEdit = !isCancelled && (inv.status !== 'FINALIZED' || isAdmin);
                    const canVoid = canVoidInvoice && !isCancelled && paid <= 0;

                    return (
                      <tr key={inv.id} className={`hover:bg-slate-50/80 transition-colors ${isCancelled ? 'bg-slate-50/40' : ''}`}>
                        {/* 1. Invoice Number + Format */}
                        <td className="py-3 px-3 align-top">
                          <button
                            onClick={() => onViewInvoice(inv.id)}
                            className="font-mono font-bold text-red-700 hover:text-red-800 hover:underline text-left block cursor-pointer"
                            title="Open Invoice Details"
                          >
                            {inv.invoiceNumber}
                          </button>
                          <div className="mt-1">{getFormatBadge(inv)}</div>
                          {inv.originalInvoiceNumber && (
                            <p className="text-[10px] text-purple-700 font-normal mt-0.5">
                              Adj: <span className="font-mono font-bold">{inv.originalInvoiceNumber}</span>
                            </p>
                          )}
                        </td>

                        {/* 2. Date & Due */}
                        <td className="py-3 px-2.5 align-top whitespace-nowrap text-slate-600">
                          <p className="font-semibold text-slate-900">{new Date(inv.invoiceDate).toLocaleDateString('en-IN')}</p>
                          {inv.dueDate && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Due: {new Date(inv.dueDate).toLocaleDateString('en-IN')}
                            </p>
                          )}
                        </td>

                        {/* 3. Party, GSTIN, Exporter, Job & Containers */}
                        <td className="py-3 px-2.5 align-top max-w-[260px]">
                          <p className="font-bold text-slate-900 truncate" title={partyName}>
                            {partyName}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[10.5px]">
                            <span className="font-mono text-slate-500">{gstin}</span>
                            {jobNumber && (
                              <span className="inline-flex items-center gap-0.5 font-mono font-semibold bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded">
                                <Ship className="w-2.5 h-2.5 text-slate-500" />
                                {jobNumber}
                              </span>
                            )}
                          </div>
                          {exporterName && (
                            <p className="text-[10.5px] text-slate-600 truncate mt-0.5" title={exporterName}>
                              Exp: {exporterName}
                            </p>
                          )}
                          {containersList.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {containersList.slice(0, 2).map((c, i) => (
                                <span
                                  key={i}
                                  className="font-mono text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200"
                                >
                                  {c.containerNumber}
                                </span>
                              ))}
                              {containersList.length > 2 && (
                                <span className="text-[10px] font-bold text-slate-500 self-center">
                                  +{containersList.length - 2} more
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* 4. Taxable & GST */}
                        <td className="py-3 px-2.5 align-top text-right whitespace-nowrap">
                          <p className="font-semibold text-slate-800">
                            {formatCurrencyWithSymbol(inv.taxableAmount || 0, inv.currency)}
                          </p>
                          <p className="text-[10.5px] text-slate-500 mt-0.5">
                            GST: {formatCurrencyWithSymbol(inv.totalGst || 0, inv.currency)}
                          </p>
                        </td>

                        {/* 5. Total / Paid / Outstanding */}
                        <td className="py-3 px-2.5 align-top text-right whitespace-nowrap">
                          <p className="font-black text-slate-900">
                            {formatCurrencyWithSymbol(inv.grandTotal, inv.currency)}
                          </p>
                          <p className="text-[10.5px] font-semibold text-emerald-600 mt-0.5">
                            Paid: {formatCurrencyWithSymbol(paid, inv.currency)}
                          </p>
                          <p className={`text-[10.5px] font-bold ${balance > 0.01 ? 'text-rose-600' : 'text-slate-400'}`}>
                            Bal: {formatCurrencyWithSymbol(balance, inv.currency)}
                          </p>
                        </td>

                        {/* 6. Document & Payment Status */}
                        <td className="py-3 px-2.5 align-top text-center whitespace-nowrap space-y-1">
                          <div>
                            <Badge
                              variant={
                                inv.status === 'FINALIZED'
                                  ? 'blue'
                                  : inv.status === 'DRAFT'
                                    ? 'slate'
                                    : isCancelled
                                      ? 'red'
                                      : 'slate'
                              }
                            >
                              {inv.status}
                            </Badge>
                          </div>
                          <div>{getPaymentStatusBadge(inv)}</div>
                        </td>

                        {/* 7. Actions (Compact 2-row grid — never clipped) */}
                        <td className="py-3 px-3 align-top">
                          <div className="flex flex-wrap items-center justify-center gap-1 max-w-[144px] mx-auto">
                            <button
                              onClick={() => onViewInvoice(inv.id)}
                              title="View Exact Saved Invoice"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-600 transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onPrintInvoice(inv)}
                              title="Print Official A4 Invoice"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-600 transition-colors cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDownloadPdf(inv)}
                              disabled={isDownloading}
                              title="Download Official PDF"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-600 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-red-600" /> : <Download className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={() => handleOpenPdf(inv)}
                              disabled={isOpeningPdf}
                              title="Open Fresh PDF in PDF Viewer"
                              data-testid={`open-pdf-btn-${inv.id}`}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isOpeningPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" /> : <ExternalLink className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={() => handleOpenEmail(inv)}
                              title="Email Invoice PDF"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-600 transition-colors cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>
                            {canEdit ? (
                              <button
                                onClick={() => handleOpenEdit(inv)}
                                title="Edit Invoice Details"
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600 transition-colors cursor-pointer"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled
                                title={isCancelled ? 'Voided invoices cannot be edited' : 'Finalized invoices require Admin role to edit'}
                                className="p-1.5 rounded-lg text-slate-300 cursor-not-allowed"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canFinalizeOrCreate && (
                              <button
                                onClick={() => handleDuplicateInvoice(inv)}
                                title="Duplicate as new Draft"
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-purple-600 transition-colors cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canVoidInvoice && !isCancelled && (
                              <button
                                onClick={() => openCancelModal(inv)}
                                disabled={!canVoid}
                                title={canVoid ? 'Cancel / Void Invoice' : 'Cannot void invoice with recorded payments'}
                                data-testid={`void-invoice-btn-${inv.id}`}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && isCancelled && (
                              <button
                                onClick={() => openRestoreModal(inv)}
                                title="Restore Voided Invoice (Admin)"
                                data-testid={`restore-invoice-btn-${inv.id}`}
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canFinalizeOrCreate && inv.status === 'DRAFT' && (
                              <button
                                onClick={() => openDeleteModal(inv)}
                                title="Delete Draft Invoice"
                                data-testid={`delete-invoice-btn-${inv.id}`}
                                className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Server-Side Pagination Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-3 bg-slate-50/80 border-t border-slate-200 text-xs gap-3">
          <div className="flex items-center gap-3 text-slate-600">
            <span>
              Showing Page <strong className="text-slate-900">{currentPage}</strong> of <strong className="text-slate-900">{totalPages}</strong> ({totalCount} Total Invoices in DB)
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Rows:</span>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                aria-label="Invoices per page"
                className="px-2 py-0.5 text-xs bg-white border border-slate-200 rounded font-medium text-slate-700"
              >
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1 || loading}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer font-medium"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>

            <span className="px-2 font-bold text-slate-900">
              {currentPage} / {totalPages}
            </span>

            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages || loading}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer font-medium"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* VOID / CANCEL INVOICE CONFIRMATION MODAL */}
      {voidTarget && (
        <Modal
          isOpen={Boolean(voidTarget)}
          onClose={() => !voidSubmitting && setVoidTarget(null)}
          title={`Void / Cancel Invoice ${voidTarget.invoiceNumber}`}
          subtitle="This sets outstanding balance to ₹0, marks the invoice CANCELLED, and logs the reason in audit history."
          maxWidth="md"
        >
          <form onSubmit={submitCancelInvoice} className="space-y-4 text-xs">
            {voidError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{voidError}</span>
              </div>
            )}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Party:</span>
                <span className="font-bold text-slate-900">{voidTarget.party?.legalName || voidTarget.billToName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Grand Total:</span>
                <span className="font-bold text-slate-900">{formatCurrencyWithSymbol(voidTarget.grandTotal, voidTarget.currency)}</span>
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Mandatory Cancellation Reason <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="e.g. Duplicate billing entry, customer revised shipment details..."
                data-testid="void-reason-input"
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={voidSubmitting}
                onClick={() => setVoidTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Keep Invoice
              </button>
              <button
                type="submit"
                disabled={voidSubmitting || voidReason.trim().length < 3}
                data-testid="confirm-void-invoice-btn"
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                {voidSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                <span>Confirm Void Invoice</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ADMIN RESTORE VOIDED INVOICE MODAL */}
      {restoreTarget && (
        <Modal
          isOpen={Boolean(restoreTarget)}
          onClose={() => !restoreSubmitting && setRestoreTarget(null)}
          title={`Restore Voided Invoice ${restoreTarget.invoiceNumber}`}
          subtitle="Admin authorization required to reinstate this voided invoice and restore its balance."
          maxWidth="md"
        >
          <form onSubmit={submitRestoreInvoice} className="space-y-4 text-xs">
            {restoreError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{restoreError}</span>
              </div>
            )}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Mandatory Admin Restoration Reason <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={restoreReason}
                onChange={(e) => setRestoreReason(e.target.value)}
                placeholder="e.g. Voided in error; approved by Admin..."
                data-testid="restore-reason-input"
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={restoreSubmitting}
                onClick={() => setRestoreTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={restoreSubmitting || restoreReason.trim().length < 3}
                data-testid="confirm-restore-invoice-btn"
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                {restoreSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                <span>Restore Invoice</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ADMIN DELETE INVOICE MODAL */}
      {deleteTarget && (
        <Modal
          isOpen={Boolean(deleteTarget)}
          onClose={() => !deleteSubmitting && setDeleteTarget(null)}
          title={`Delete Draft Invoice ${deleteTarget.invoiceNumber}`}
          subtitle="Only unissued DRAFT invoices can be permanently deleted. Issued bills must be Voided / Cancelled."
          maxWidth="md"
        >
          <div className="space-y-4 text-xs">
            {deleteError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}
            <p className="text-slate-700">
              Are you sure you want to permanently delete draft invoice <strong className="font-mono">{deleteTarget.invoiceNumber}</strong> for{' '}
              <strong>{deleteTarget.party?.legalName || deleteTarget.billToName}</strong>? It will be removed from the register and dashboard counts immediately.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={submitDeleteInvoice}
                data-testid="confirm-delete-invoice-btn"
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                {deleteSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ========================================================
          6. EDIT INVOICE MODAL
          ======================================================== */}
      {editModalOpen && editingInvoice && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="relative bg-white rounded-2xl shadow-2xl max-w-xl w-full border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150 text-xs">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 bg-slate-900 text-white">
              <div className="flex items-center gap-2.5">
                <Edit className="w-4 h-4 text-red-500" />
                <div>
                  <h3 className="font-bold text-sm">Edit Invoice {editingInvoice.invoiceNumber}</h3>
                  <p className="text-[10.5px] text-slate-400">
                    Recipient: {editingInvoice.party?.legalName || editingInvoice.billToName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-md transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {editError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{editError}</span>
                </div>
              )}

              {editingInvoice.status === 'FINALIZED' && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    This invoice is finalized. General details can be updated; tax values and financial lines remain protected.
                  </span>
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-500">Invoice / Bill Number</span>
                  <span className="font-mono font-bold text-slate-900 text-xs">{editingInvoice.invoiceNumber}</span>
                </div>
                {isAdmin && editingInvoice.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    data-testid="modal-edit-inv-no-btn"
                    onClick={() => setCorrectingInvoiceNoTarget(editingInvoice)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-[#0F294A] hover:bg-blue-100 cursor-pointer"
                  >
                    <Hash className="w-3 h-3 text-blue-700" />
                    <span>Edit Invoice No.</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Invoice Date</label>
                  <input
                    type="date"
                    required
                    value={editInvoiceDate}
                    onChange={(e) => setEditInvoiceDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-red-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-red-500 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Shipping Bill (SB) Numbers</label>
                <input
                  type="text"
                  value={editSbNumbers}
                  onChange={(e) => setEditSbNumbers(e.target.value)}
                  placeholder="e.g. 1234567, 7654321"
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-red-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Recipient Name</label>
                  <input
                    type="text"
                    value={editConsigneeName}
                    onChange={(e) => setEditConsigneeName(e.target.value)}
                    placeholder="Overseas Buyer / Recipient"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-red-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Recipient / Delivery Address</label>
                  <input
                    type="text"
                    value={editConsigneeAddress}
                    onChange={(e) => setEditConsigneeAddress(e.target.value)}
                    placeholder="Buyer destination address"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-red-500 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Invoice Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-red-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Terms & Conditions</label>
                <textarea
                  rows={2}
                  value={editTerms}
                  onChange={(e) => setEditTerms(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-red-500 font-medium"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold transition-colors disabled:opacity-50 shadow-sm"
                >
                  {savingEdit ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Update Invoice</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          7. EMAIL SEND MODAL INTEGRATION
          ======================================================== */}
      {emailModalOpen && selectedInvoiceForEmail && (
        <EmailSendModal
          isOpen={emailModalOpen}
          onClose={() => setEmailModalOpen(false)}
          invoice={selectedInvoiceForEmail}
        />
      )}

      {/* Reopen / Edit Full H&T & Empty Container Forms */}
      <Suspense fallback={null}>
        {editingFullHt && (
          <HtBillForm
            isOpen={Boolean(editingFullHt)}
            initialInvoice={editingFullHt}
            onClose={() => setEditingFullHt(null)}
            onSuccess={async (saved) => {
              setEditingFullHt(null);
              setInvoices((prev) => prev.map((r) => (r.id === saved.id ? { ...r, ...saved } : r)));
              await fetchInvoices(true);
              window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
              onPrintInvoice(saved);
            }}
          />
        )}
        {editingFullEc && (
          <EmptyContainerForm
            isOpen={Boolean(editingFullEc)}
            initialInvoice={editingFullEc}
            onClose={() => setEditingFullEc(null)}
            onSuccess={async (saved) => {
              setEditingFullEc(null);
              setInvoices((prev) => prev.map((r) => (r.id === saved.id ? { ...r, ...saved } : r)));
              await fetchInvoices(true);
              window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
              onPrintInvoice(saved);
            }}
          />
        )}
        {editingFullClearance && (
          <ClearanceBillForm
            isOpen={Boolean(editingFullClearance)}
            initialInvoice={editingFullClearance}
            onClose={() => setEditingFullClearance(null)}
            onSuccess={async (saved) => {
              setEditingFullClearance(null);
              setInvoices((prev) => prev.map((r) => (r.id === saved.id ? { ...r, ...saved } : r)));
              await fetchInvoices(true);
              window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
              onPrintInvoice(saved);
            }}
          />
        )}
        {editingFullTaxInvoice && (
          <TaxInvoiceForm
            isOpen={Boolean(editingFullTaxInvoice)}
            initialInvoice={editingFullTaxInvoice}
            onClose={() => setEditingFullTaxInvoice(null)}
            onSuccess={async (saved) => {
              setEditingFullTaxInvoice(null);
              setInvoices((prev) => prev.map((r) => (r.id === saved.id ? { ...r, ...saved } : r)));
              await fetchInvoices(true);
              window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
              onPrintInvoice(saved);
            }}
          />
        )}
      </Suspense>
      {correctingInvoiceNoTarget && (
        <CorrectInvoiceNumberModal
          isOpen={Boolean(correctingInvoiceNoTarget)}
          onClose={() => setCorrectingInvoiceNoTarget(null)}
          invoice={correctingInvoiceNoTarget as any}
          onSuccess={(res) => {
            setEditingInvoice((prev) => (prev && prev.id === res.invoice.id ? { ...prev, ...res.invoice } : prev));
            setFeedbackBanner({
              type: 'success',
              text: `Invoice number updated from ${res.previousInvoiceNumber} to ${res.invoiceNumber}.${res.supersededDocumentCount > 0 ? ` ${res.supersededDocumentCount} earlier PDF(s) preserved as Superseded.` : ''}`,
            });
            fetchInvoices(true);
          }}
        />
      )}
    </div>
  );
};
