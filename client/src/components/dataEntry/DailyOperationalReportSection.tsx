import React, { useState, useEffect, useMemo } from 'react';
import {
  FileSpreadsheet,
  Plus,
  List,
  Search,
  Filter,
  Calendar,
  Building2,
  Ship,
  Box,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  Edit2,
  Trash2,
  RotateCcw,
  Download,
  Settings2,
  Save,
  Clock,
  ArrowRight,
  ChevronRight,
  X,
  FileText,
  UserCheck,
  MapPin,
  Barcode,
  ClipboardList,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  DataEntryRecord,
  DataEntryContainerItem,
  OperationalContextData,
} from '../../types/index';
import { Modal } from '../common/Modal';

interface DailyOperationalReportSectionProps {
  embedded?: boolean;
  externalTab?: 'form' | 'records';
  externalSearch?: string;
}

const DEFAULT_CONTAINER_SIZES = ['20 FT', '40 FT', '40 FT HC', '45 FT'];
const DEFAULT_CONTAINER_TYPES = ['DRY', 'REEFER', 'OPEN_TOP', 'FLAT_RACK', 'TANK'];

export const DailyOperationalReportSection: React.FC<DailyOperationalReportSectionProps> = ({
  embedded = false,
  externalTab,
  externalSearch,
}) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  // Sub-tab: 'form' | 'records'
  const [activeTab, setActiveTab] = useState<'form' | 'records'>(externalTab || 'form');

  // Context Data from Master Records (Parties, Jobs, Invoices, Users)
  const [contextData, setContextData] = useState<OperationalContextData>({
    parties: [],
    jobs: [],
    invoices: [],
    users: [],
    containerSizes: DEFAULT_CONTAINER_SIZES,
    containerTypes: DEFAULT_CONTAINER_TYPES,
    cfsLocations: [],
  });
  const [loadingContext, setLoadingContext] = useState<boolean>(true);

  // Auto-generated Next Daily Report Number
  const [nextEntryNumber, setNextEntryNumber] = useState<string>('DOR-2026-0001');

  // Configurable Labels for Points 1, 4, 12
  const [showLabelConfig, setShowLabelConfig] = useState<boolean>(false);
  const [field1Label, setField1Label] = useState<string>('Serial Number / Daily Report');
  const [field4Label, setField4Label] = useState<string>('Shipment (one container), Location & FCS/CFS');
  const [field12Label, setField12Label] = useState<string>('Gate Out');

  // 14 Operational Fields State
  const [entryNumber, setEntryNumber] = useState<string>('');
  const [operationDate, setOperationDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [jobNumber, setJobNumber] = useState<string>('');
  const [jobDate, setJobDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerGstin, setCustomerGstin] = useState<string>('');
  const [operatorId, setOperatorId] = useState<string>(user?.id || '');
  const [operatorName, setOperatorName] = useState<string>(user?.name || '');
  const [shipment, setShipment] = useState<string>('');
  const [location, setLocation] = useState<string>('');
  const [cfsLocation, setCfsLocation] = useState<string>('');
  const [bookingNumber, setBookingNumber] = useState<string>('');
  const [doNumber, setDoNumber] = useState<string>('');
  const [invoiceCfs, setInvoiceCfs] = useState<string>('');
  const [mskInvoiceNo, setMskInvoiceNo] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');

  // Multi-Container Rows
  const [containers, setContainers] = useState<DataEntryContainerItem[]>([
    {
      containerNumber: '',
      size: '20 FT',
      type: 'DRY',
      sealNumber: '',
      emptyInDate: '',
      cartingDate: '',
      stuffingDate: '',
      gateInDate: '',
      gateOutDate: '',
      remarks: '',
    },
  ]);

  // Form Submission Status
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [lastSavedRecord, setLastSavedRecord] = useState<DataEntryRecord | null>(null);

  // Records Table & Filter State
  const [records, setRecords] = useState<DataEntryRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState<boolean>(false);
  const [recordsError, setRecordsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>(externalSearch || '');

  useEffect(() => {
    if (externalTab) setActiveTab(externalTab);
  }, [externalTab]);

  useEffect(() => {
    if (externalSearch !== undefined) {
      setSearchQuery(externalSearch);
      if (externalSearch.trim()) setActiveTab('records');
    }
  }, [externalSearch]);
  const [filterStartDate, setFilterStartDate] = useState<string>('');
  const [filterEndDate, setFilterEndDate] = useState<string>('');
  const [filterPartyId, setFilterPartyId] = useState<string>('');
  const [filterOperatorId, setFilterOperatorId] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  // View / Edit / Delete Modal State
  const [viewRecord, setViewRecord] = useState<DataEntryRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<DataEntryRecord | null>(null);
  const [deleteConfirmRecord, setDeleteConfirmRecord] = useState<DataEntryRecord | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  // 1. Fetch Master Context & Next Serial Number on Mount
  useEffect(() => {
    let mounted = true;
    const loadInitData = async () => {
      setLoadingContext(true);
      try {
        const [ctx, nextNum] = await Promise.all([
          api.getDataEntryOperationalContext(),
          api.getDataEntryNextNumber(),
        ]);
        if (mounted) {
          if (ctx) {
            setContextData(ctx);
            if (ctx.cfsLocations && ctx.cfsLocations.length > 0 && !cfsLocation) {
              setCfsLocation(ctx.cfsLocations[0]);
            }
          }
          if (nextNum?.nextNumber) {
            setNextEntryNumber(nextNum.nextNumber);
            if (!entryNumber) setEntryNumber(nextNum.nextNumber);
          }
        }
      } catch (err) {
        console.error('Failed to load operational context:', err);
      } finally {
        if (mounted) setLoadingContext(false);
      }
    };
    loadInitData();
    return () => {
      mounted = false;
    };
  }, []);

  // Update operator name if user or operatorId changes
  useEffect(() => {
    if (operatorId && contextData.users.length > 0) {
      const u = contextData.users.find((x) => x.id === operatorId);
      if (u) setOperatorName(u.name);
    } else if (user?.name) {
      setOperatorName(user.name);
    }
  }, [operatorId, contextData.users, user]);

  // Filtered Jobs based on selected Customer
  const customerFilteredJobs = useMemo(() => {
    if (!selectedPartyId) return contextData.jobs;
    return contextData.jobs.filter((j) => j.partyId === selectedPartyId);
  }, [selectedPartyId, contextData.jobs]);

  // Handle Customer Selection -> Auto-fill details & narrow jobs
  const handleSelectCustomer = (partyId: string) => {
    setSelectedPartyId(partyId);
    if (!partyId) {
      setCustomerName('');
      setCustomerGstin('');
      return;
    }
    const party = contextData.parties.find((p) => p.id === partyId);
    if (party) {
      setCustomerName(party.legalName || party.tradeName || '');
      setCustomerGstin(party.gstin || '');
    }
  };

  // Handle Job Selection -> Auto-fill Customer, Shipment, Booking, CFS, Date
  const handleSelectJob = (jobId: string) => {
    setSelectedJobId(jobId);
    if (!jobId) {
      setJobNumber('');
      return;
    }
    const job = contextData.jobs.find((j) => j.id === jobId);
    if (job) {
      setJobNumber(job.jobNumber);
      if (job.createdAt) {
        setJobDate(new Date(job.createdAt).toISOString().split('T')[0]);
      }
      if (job.partyId) {
        setSelectedPartyId(job.partyId);
        const party = contextData.parties.find((p) => p.id === job.partyId);
        if (party) {
          setCustomerName(party.legalName || party.tradeName || '');
          setCustomerGstin(party.gstin || '');
        }
      }
      if (job.shipmentRef) setShipment(job.shipmentRef);
      if (job.bookingDetails) setBookingNumber(job.bookingDetails);
      if (job.port || job.destination) {
        setLocation(job.destination || job.port || '');
      }
    }
  };

  // Add / Remove Container Rows
  const handleAddContainerRow = () => {
    setContainers((prev) => [
      ...prev,
      {
        containerNumber: '',
        size: '20 FT',
        type: 'DRY',
        sealNumber: '',
        emptyInDate: '',
        cartingDate: '',
        stuffingDate: '',
        gateInDate: '',
        gateOutDate: '',
        remarks: '',
      },
    ]);
  };

  const handleRemoveContainerRow = (index: number) => {
    if (containers.length <= 1) return;
    setContainers((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleContainerChange = (index: number, field: keyof DataEntryContainerItem, val: string) => {
    setContainers((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: val };
      return copy;
    });
  };

  // Reset Form
  const handleResetForm = () => {
    setEntryNumber(nextEntryNumber);
    setOperationDate(new Date().toISOString().split('T')[0]);
    setSelectedJobId('');
    setJobNumber('');
    setJobDate(new Date().toISOString().split('T')[0]);
    setSelectedPartyId('');
    setCustomerName('');
    setCustomerGstin('');
    setShipment('');
    setLocation('');
    setBookingNumber('');
    setDoNumber('');
    setInvoiceCfs('');
    setMskInvoiceNo('');
    setRemarks('');
    setContainers([
      {
        containerNumber: '',
        size: '20 FT',
        type: 'DRY',
        sealNumber: '',
        emptyInDate: '',
        cartingDate: '',
        stuffingDate: '',
        gateInDate: '',
        gateOutDate: '',
        remarks: '',
      },
    ]);
    setFormError(null);
    setFormSuccess(null);
    setEditingRecord(null);
  };

  // Submit / Save Operational Entry (status: 'ACTIVE' | 'DRAFT')
  const handleSaveReport = async (status: 'ACTIVE' | 'DRAFT') => {
    setFormError(null);
    setFormSuccess(null);

    // Validation
    const cleanEntryNum = (entryNumber.trim() || nextEntryNumber).toUpperCase();
    if (!cleanEntryNum) {
      setFormError('Report / Serial Number is required.');
      return;
    }

    // Check containers
    const cleanContainers = containers.map((c) => ({
      ...c,
      containerNumber: (c.containerNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''),
      size: c.size || '20 FT',
      type: c.type || 'DRY',
    }));

    if (status === 'ACTIVE') {
      const hasInvalidContainer = cleanContainers.some((c) => !c.containerNumber || c.containerNumber.length < 5);
      if (hasInvalidContainer && cleanContainers.length === 1 && !cleanContainers[0].containerNumber) {
        setFormError('Please enter at least one valid container number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const primaryContainer = cleanContainers[0] || {
        containerNumber: 'PENDING',
        size: '20 FT',
        type: 'DRY',
      };

      const payload = {
        entryNumber: cleanEntryNum,
        reportNumber: cleanEntryNum,
        operationType: 'DAILY_REPORT',
        operationDate: operationDate ? new Date(operationDate).toISOString() : new Date().toISOString(),
        status,
        isDraft: status === 'DRAFT',

        // 14 Operational Points
        jobNumber: jobNumber.trim(),
        jobDate: jobDate ? new Date(jobDate).toISOString() : undefined,
        jobId: selectedJobId || undefined,
        partyId: selectedPartyId || undefined,
        customerName: customerName.trim(),
        operatorId: operatorId || user?.id,
        operatorName: operatorName.trim() || user?.name || 'Operator',
        shipment: shipment.trim(),
        location: location.trim(),
        cfsLocation: cfsLocation.trim(),
        bookingNumber: bookingNumber.trim(),
        doNumber: doNumber.trim(),
        size: primaryContainer.size,
        type: primaryContainer.type,
        containerNumber: primaryContainer.containerNumber,
        sealNumber: primaryContainer.sealNumber || '',
        emptyInDate: primaryContainer.emptyInDate || undefined,
        cartingDate: primaryContainer.cartingDate || undefined,
        stuffingDate: primaryContainer.stuffingDate || undefined,
        gateInDate: primaryContainer.gateInDate || undefined,
        gateOutDate: primaryContainer.gateOutDate || undefined,
        invoiceCfs: invoiceCfs.trim(),
        mskInvoiceNo: mskInvoiceNo.trim(),
        containers: cleanContainers,

        // Configurable Field Labels (Points 1, 4, 12)
        field1Label,
        field4Label,
        field12Label,
        remarks: remarks.trim(),
      };

      if (editingRecord) {
        // Update
        const res = await api.updateDataEntry(editingRecord.id, payload);
        if (res.success && res.record) {
          setLastSavedRecord(res.record);
          setFormSuccess(`Daily Report #${res.record.entryNumber} updated successfully!`);
          handleResetForm();
          fetchRecords();
        }
      } else {
        // Create
        const res = await api.createDataEntry(payload);
        if (res.success && res.record) {
          setLastSavedRecord(res.record);
          setFormSuccess(
            `Daily Report #${res.record.entryNumber} saved as ${status === 'DRAFT' ? 'DRAFT' : 'ACTIVE'} successfully!`
          );
          // Advance next number
          const nextNum = await api.getDataEntryNextNumber();
          if (nextNum?.nextNumber) {
            setNextEntryNumber(nextNum.nextNumber);
          }
          handleResetForm();
          fetchRecords();
        }
      }
    } catch (err: any) {
      setFormError(err.message || 'Failed to save operational report.');
    } finally {
      setSubmitting(false);
    }
  };

  // Fetch Records with Filters
  const fetchRecords = async () => {
    setLoadingRecords(true);
    setRecordsError(null);
    try {
      const res = await api.getDataEntries({
        search: searchQuery.trim(),
        startDate: filterStartDate,
        endDate: filterEndDate,
        partyId: filterPartyId,
        operatorId: filterOperatorId,
        status: filterStatus === 'ALL' ? '' : filterStatus,
        limit: 100,
      });
      setRecords(res.records || []);
    } catch (err: any) {
      setRecordsError(err.message || 'Failed to load daily report register.');
    } finally {
      setLoadingRecords(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'records') {
      fetchRecords();
    }
  }, [
    activeTab,
    searchQuery,
    filterStartDate,
    filterEndDate,
    filterPartyId,
    filterOperatorId,
    filterStatus,
  ]);

  // Export to Excel (.xlsx) using ExcelJS
  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      await api.exportDataEntriesExcel({
        search: searchQuery.trim(),
        startDate: filterStartDate,
        endDate: filterEndDate,
        partyId: filterPartyId,
        operatorId: filterOperatorId,
        status: filterStatus === 'ALL' ? '' : filterStatus,
      });
    } catch (err: any) {
      alert('Failed to export Excel report: ' + (err.message || 'Unknown error'));
    } finally {
      setExportingExcel(false);
    }
  };

  // Load record into Form for editing
  const handleEditRecord = (rec: DataEntryRecord) => {
    setEditingRecord(rec);
    setEntryNumber(rec.entryNumber || '');
    setOperationDate(rec.operationDate ? rec.operationDate.slice(0, 10) : '');
    setJobNumber(rec.jobNumber || rec.meta?.jobNumber || '');
    setJobDate(rec.jobDate ? rec.jobDate.slice(0, 10) : '');
    setSelectedJobId(rec.jobId || rec.meta?.jobId || '');
    setSelectedPartyId(rec.partyId || rec.meta?.partyId || '');
    setCustomerName(rec.customerName || rec.exporterName || rec.meta?.customerName || '');
    setOperatorId(rec.operatorId || rec.createdById || '');
    setOperatorName(rec.operatorName || rec.createdByName || '');
    setShipment(rec.shipment || rec.meta?.shipment || '');
    setLocation(rec.location || rec.meta?.location || '');
    setCfsLocation(rec.cfsLocation || rec.meta?.cfsLocation || '');
    setBookingNumber(rec.bookingNumber || rec.meta?.bookingNumber || '');
    setDoNumber(rec.doNumber || rec.meta?.doNumber || '');
    setInvoiceCfs(rec.invoiceCfs || rec.meta?.invoiceCfs || '');
    setMskInvoiceNo(rec.mskInvoiceNo || rec.meta?.mskInvoiceNo || '');
    setRemarks(rec.meta?.remarks || rec.remarks || '');

    if (rec.field1Label) setField1Label(rec.field1Label);
    if (rec.field4Label) setField4Label(rec.field4Label);
    if (rec.field12Label) setField12Label(rec.field12Label);

    if (rec.containers && rec.containers.length > 0) {
      setContainers(rec.containers);
    } else {
      setContainers([
        {
          containerNumber: rec.containerNumber || '',
          size: rec.containerSize || '20 FT',
          type: rec.containerType || 'DRY',
          sealNumber: rec.sealNumber || '',
          emptyInDate: rec.emptyInDate || '',
          cartingDate: rec.cartingDate || '',
          stuffingDate: rec.stuffingDate || '',
          gateInDate: rec.gateInDate || '',
          gateOutDate: rec.gateOutDate || '',
          remarks: rec.remarks || '',
        },
      ]);
    }

    setActiveTab('form');
  };

  // Delete Record
  const handleDeleteRecord = async () => {
    if (!deleteConfirmRecord) return;
    setDeleting(true);
    try {
      const res = await api.deleteDataEntry(deleteConfirmRecord.id);
      if (res.success) {
        setDeleteConfirmRecord(null);
        fetchRecords();
      }
    } catch (err: any) {
      alert('Failed to delete report: ' + (err.message || 'Unknown error'));
    } finally {
      setDeleting(false);
    }
  };

  // Stats calculation
  const stats = useMemo(() => {
    const total = records.length;
    const active = records.filter((r) => r.status === 'ACTIVE' || !r.status).length;
    const draft = records.filter((r) => r.status === 'DRAFT').length;
    let totalContainers = 0;
    records.forEach((r) => {
      totalContainers += r.containers && r.containers.length > 0 ? r.containers.length : 1;
    });
    return { total, active, draft, totalContainers };
  }, [records]);

  return (
    <div className="space-y-6">
      {/* Top Banner & Module Navigation Header */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-700 to-indigo-800 flex items-center justify-center text-white shadow-md">
              <ClipboardList className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  Daily Operational Report
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                  Daily Shift & Container Log
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Multi-Container Operations • Live Customer & Job Linking • Excel Export
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2.5">
            {/* Tab switchers */}
            <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setActiveTab('form')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-all ${
                  activeTab === 'form'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                {editingRecord ? 'Edit Daily Report' : 'New Daily Report'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('records')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-all ${
                  activeTab === 'records'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Daily Register
                {records.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-50 text-blue-700 font-bold border border-blue-200">
                    {records.length}
                  </span>
                )}
              </button>
            </div>

            {/* Configurable Labels Toggle */}
            <button
              type="button"
              onClick={() => setShowLabelConfig(!showLabelConfig)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                showLabelConfig
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
              title="Customize handwritten field labels (Points 1, 4, 12)"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Labels Config
            </button>

            {/* Prominent Export to Excel (.xlsx) Button */}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exportingExcel}
              className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 shadow-sm transition-all disabled:opacity-50"
            >
              {exportingExcel ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 text-emerald-100" />
              )}
              <span>Export to Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Configurable Labels Settings Drawer */}
        {showLabelConfig && (
          <div className="mt-4 pt-4 border-t border-slate-200 bg-slate-50/70 p-4 rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Settings2 className="w-3.5 h-3.5 text-indigo-600" />
                Reference Label Verification & Customization (Points 1, 4, 12)
              </span>
              <button
                type="button"
                onClick={() => setShowLabelConfig(false)}
                className="text-slate-400 hover:text-slate-600 text-xs"
              >
                Close
              </button>
            </div>
            <p className="text-[11px] text-slate-600 mb-3">
              Configure or fine-tune handwritten reference labels as requested in the workflow specification.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Point 1 Label (Default: Serial Number / Daily Report)
                </label>
                <input
                  type="text"
                  value={field1Label}
                  onChange={(e) => setField1Label(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Point 4 Label (Default: Shipment, Location & FCS/CFS)
                </label>
                <input
                  type="text"
                  value={field4Label}
                  onChange={(e) => setField4Label(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Point 12 Label (Default: Gate Out)
                </label>
                <input
                  type="text"
                  value={field12Label}
                  onChange={(e) => setField12Label(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Tab 1: Form View */}
      {activeTab === 'form' && (
        <div className="space-y-6">
          {formError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-rose-800 text-xs shadow-sm">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Validation Error:</span> {formError}
              </div>
            </div>
          )}

          {formSuccess && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between gap-2.5 text-emerald-800 text-xs shadow-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>{formSuccess}</span>
              </div>
              <button
                type="button"
                onClick={() => setFormSuccess(null)}
                className="text-emerald-700 hover:text-emerald-900 font-bold"
              >
                &times;
              </button>
            </div>
          )}

          {editingRecord && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-amber-700" />
                <span>
                  Editing Report: <strong>#{editingRecord.entryNumber}</strong> (Created by{' '}
                  {editingRecord.createdByName || 'Operator'})
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetForm}
                className="text-xs px-2.5 py-1 bg-white border border-amber-300 text-amber-800 rounded hover:bg-amber-100 font-medium"
              >
                Cancel Edit
              </button>
            </div>
          )}

          {/* Form Container */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            {/* Section A: Report, Customer & Job Auto-Fill Connections (Points 1, 2, 3) */}
            <div className="p-5 border-b border-slate-200 bg-slate-50/50">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold">
                    1
                  </span>
                  Report, Job & Customer Identification (Points 1, 2, 3)
                </h2>
                <span className="text-[11px] text-slate-500 italic">
                  Selecting a Job or Customer automatically links and populates associated ERP records
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* Point 1: Serial Number / Daily Report */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {field1Label} <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={entryNumber}
                      onChange={(e) => setEntryNumber(e.target.value)}
                      placeholder={nextEntryNumber}
                      className="w-full text-xs font-mono font-bold px-3 py-2 border border-slate-300 rounded-lg bg-white text-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <span className="text-[10px] text-slate-400">Sequential ID (e.g. DOR-2026-0001)</span>
                </div>

                {/* Report Date */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Report Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={operationDate}
                    onChange={(e) => setOperationDate(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Point 3: Customer Selector (Party Master) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 3: Customer / Party <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={selectedPartyId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select Customer (Party) --</option>
                    {contextData.parties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.legalName || p.tradeName} {p.gstin ? `(${p.gstin})` : ''}
                      </option>
                    ))}
                  </select>
                  {customerGstin && (
                    <span className="text-[10px] text-emerald-600 font-medium">GSTIN: {customerGstin}</span>
                  )}
                </div>

                {/* Point 3 (cont): Operator */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 3: Operator Name
                  </label>
                  <select
                    value={operatorId}
                    onChange={(e) => setOperatorId(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {contextData.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                  <span className="text-[10px] text-slate-400">Current operator: {operatorName}</span>
                </div>
              </div>

              {/* Point 2: Job Selector & Date */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 pt-3 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 2: Link Job Number (Auto-fills data)
                  </label>
                  <select
                    value={selectedJobId}
                    onChange={(e) => handleSelectJob(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select or link existing Job --</option>
                    {customerFilteredJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.jobNumber} — {j.party?.legalName || 'No Party'} (
                        {j.shipmentRef || 'No shipment'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Job Number (Manual / Ref)
                  </label>
                  <input
                    type="text"
                    value={jobNumber}
                    onChange={(e) => setJobNumber(e.target.value)}
                    placeholder="e.g. MSK/JOB/2026/0550"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Job Date
                  </label>
                  <input
                    type="date"
                    value={jobDate}
                    onChange={(e) => setJobDate(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Section B: Logistics, Booking, DO & Invoices (Points 4, 5, 6, 13, 14) */}
            <div className="p-5 border-b border-slate-200 bg-white">
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold">
                  2
                </span>
                Shipment, Location, Booking & Invoice References (Points 4, 5, 6, 13, 14)
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Point 4: Shipment */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 4: {field4Label} — Shipment / Vessel Voyage
                  </label>
                  <input
                    type="text"
                    value={shipment}
                    onChange={(e) => setShipment(e.target.value)}
                    placeholder="e.g. MSC CLAUDIA V.2401W / One Container"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Point 4: Location / Yard */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 4: Location / Terminal / Yard
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. JNPT Nhava Sheva / BMCT"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Point 4: FCS / CFS Location */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 4: FCS / CFS Facility
                  </label>
                  <input
                    type="text"
                    value={cfsLocation}
                    onChange={(e) => setCfsLocation(e.target.value)}
                    placeholder="e.g. JWR CFS, Nhava Sheva"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Point 5: Booking Number */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 5: Booking Number
                  </label>
                  <input
                    type="text"
                    value={bookingNumber}
                    onChange={(e) => setBookingNumber(e.target.value)}
                    placeholder="e.g. BKG-992817"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Point 6: DO (Delivery Order) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 6: DO (Delivery Order No)
                  </label>
                  <input
                    type="text"
                    value={doNumber}
                    onChange={(e) => setDoNumber(e.target.value)}
                    placeholder="e.g. DO-2026-4401"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Point 13: Invoice CFS */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 13: Invoice CFS
                  </label>
                  <input
                    type="text"
                    value={invoiceCfs}
                    onChange={(e) => setInvoiceCfs(e.target.value)}
                    placeholder="e.g. CFS/2026/089"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Point 14: MSK Invoice no */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Point 14: MSK Invoice No
                  </label>
                  <input
                    type="text"
                    value={mskInvoiceNo}
                    onChange={(e) => setMskInvoiceNo(e.target.value)}
                    placeholder="e.g. MSK/2026-27/0048"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* General Remarks */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Operational Remarks / Notes
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g. Priority dispatch, direct delivery to ICD"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Section C: Multi-Container Operational Tracking (Points 7, 8, 9, 10, 11, 12) */}
            <div className="p-5 bg-slate-50/70">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold">
                      3
                    </span>
                    Container Operational Details & Timestamps (Points 7, 8, 9, 10, 11, 12)
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Supports multiple containers under one job. All containers sync automatically to central tracking.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddContainerRow}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Container
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white shadow-xs">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100/80 text-slate-700 border-b border-slate-200 font-semibold">
                      <th className="py-2.5 px-3 text-center w-10">#</th>
                      <th className="py-2.5 px-3 min-w-[130px]">
                        Point 9: Container No <span className="text-rose-500">*</span>
                      </th>
                      <th className="py-2.5 px-3 w-28">Point 7: Size</th>
                      <th className="py-2.5 px-3 w-28">Point 9: Type</th>
                      <th className="py-2.5 px-3 min-w-[110px]">Seal No</th>
                      <th className="py-2.5 px-3 min-w-[120px]">Point 8: Empty In</th>
                      <th className="py-2.5 px-3 min-w-[120px]">Point 8: Carting</th>
                      <th className="py-2.5 px-3 min-w-[120px]">Point 10: Stuffing</th>
                      <th className="py-2.5 px-3 min-w-[120px]">Point 11: Gate In</th>
                      <th className="py-2.5 px-3 min-w-[120px]">Point 12: {field12Label}</th>
                      <th className="py-2.5 px-3 text-center w-12">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {containers.map((cont, idx) => (
                      <tr key={idx} className="hover:bg-blue-50/30 transition-colors">
                        <td className="py-2 px-3 text-center font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={cont.containerNumber}
                            onChange={(e) =>
                              handleContainerChange(idx, 'containerNumber', e.target.value.toUpperCase())
                            }
                            placeholder="MSKU1234567"
                            className="w-full text-xs font-mono font-semibold uppercase px-2 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={cont.size}
                            onChange={(e) => handleContainerChange(idx, 'size', e.target.value)}
                            className="w-full text-xs px-2 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          >
                            {DEFAULT_CONTAINER_SIZES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={cont.type}
                            onChange={(e) => handleContainerChange(idx, 'type', e.target.value)}
                            className="w-full text-xs px-2 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          >
                            {DEFAULT_CONTAINER_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={cont.sealNumber || ''}
                            onChange={(e) => handleContainerChange(idx, 'sealNumber', e.target.value)}
                            placeholder="SEAL-019"
                            className="w-full text-xs px-2 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="date"
                            value={cont.emptyInDate || ''}
                            onChange={(e) => handleContainerChange(idx, 'emptyInDate', e.target.value)}
                            className="w-full text-[11px] px-1.5 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="date"
                            value={cont.cartingDate || ''}
                            onChange={(e) => handleContainerChange(idx, 'cartingDate', e.target.value)}
                            className="w-full text-[11px] px-1.5 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="date"
                            value={cont.stuffingDate || ''}
                            onChange={(e) => handleContainerChange(idx, 'stuffingDate', e.target.value)}
                            className="w-full text-[11px] px-1.5 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="date"
                            value={cont.gateInDate || ''}
                            onChange={(e) => handleContainerChange(idx, 'gateInDate', e.target.value)}
                            className="w-full text-[11px] px-1.5 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="date"
                            value={cont.gateOutDate || ''}
                            onChange={(e) => handleContainerChange(idx, 'gateOutDate', e.target.value)}
                            className="w-full text-[11px] px-1.5 py-1 border border-slate-300 rounded focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveContainerRow(idx)}
                            disabled={containers.length <= 1}
                            className="text-slate-400 hover:text-rose-600 disabled:opacity-30 disabled:hover:text-slate-400 transition-colors"
                            title="Remove container"
                          >
                            <Trash2 className="w-4 h-4 mx-auto" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section D: Form Action Buttons (Save Daily Entry, Save as Draft, Clear) */}
            <div className="p-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-500">
                Total Containers in Report: <strong className="text-slate-800">{containers.length}</strong>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleResetForm}
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  Reset Form
                </button>

                {/* Save as Draft */}
                <button
                  type="button"
                  onClick={() => handleSaveReport('DRAFT')}
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-amber-300 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 transition-colors disabled:opacity-50"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  Save as Draft
                </button>

                {/* Save Daily Entry (Active) */}
                <button
                  type="button"
                  onClick={() => handleSaveReport('ACTIVE')}
                  disabled={submitting}
                  className="flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-95 text-xs font-bold text-white shadow-sm transition-all disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{editingRecord ? 'Update Daily Entry' : 'Save Daily Entry'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Records Register View */}
      {activeTab === 'records' && (
        <div className="space-y-4">
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 uppercase">Total Reports</span>
              <p className="text-xl font-bold text-slate-900 mt-1">{stats.total}</p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs bg-emerald-50/20">
              <span className="text-[11px] font-semibold text-emerald-700 uppercase">Active Reports</span>
              <p className="text-xl font-bold text-emerald-800 mt-1">{stats.active}</p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs bg-amber-50/20">
              <span className="text-[11px] font-semibold text-amber-700 uppercase">Draft Reports</span>
              <p className="text-xl font-bold text-amber-800 mt-1">{stats.draft}</p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-blue-200 shadow-2xs bg-blue-50/20">
              <span className="text-[11px] font-semibold text-blue-700 uppercase">Total Containers</span>
              <p className="text-xl font-bold text-blue-800 mt-1">{stats.totalContainers}</p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search container, job, DO..."
                  className="w-full text-xs pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {/* Start Date */}
              <div>
                <input
                  type="date"
                  value={filterStartDate}
                  onChange={(e) => setFilterStartDate(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 text-slate-700"
                />
              </div>

              {/* End Date */}
              <div>
                <input
                  type="date"
                  value={filterEndDate}
                  onChange={(e) => setFilterEndDate(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 text-slate-700"
                />
              </div>

              {/* Customer Filter */}
              <div>
                <select
                  value={filterPartyId}
                  onChange={(e) => setFilterPartyId(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 text-slate-700"
                >
                  <option value="">All Customers</option>
                  {contextData.parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.legalName || p.tradeName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status Filter */}
              <div>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 text-slate-700"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="DRAFT">DRAFT</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-[11px] text-slate-500">
                Showing {records.length} operational record{records.length !== 1 ? 's' : ''}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterStartDate('');
                    setFilterEndDate('');
                    setFilterPartyId('');
                    setFilterOperatorId('');
                    setFilterStatus('ALL');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 underline"
                >
                  Reset Filters
                </button>

                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={exportingExcel}
                  className="flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-all disabled:opacity-50"
                >
                  {exportingExcel ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                  )}
                  Export Filtered (.xlsx)
                </button>
              </div>
            </div>
          </div>

          {/* Records Table */}
          <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
            {loadingRecords ? (
              <div className="p-12 text-center text-slate-500">
                <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600 mb-2" />
                <p className="text-xs">Loading operational report register...</p>
              </div>
            ) : recordsError ? (
              <div className="p-8 text-center text-rose-600">
                <AlertCircle className="w-6 h-6 mx-auto mb-1" />
                <p className="text-xs font-semibold">{recordsError}</p>
              </div>
            ) : records.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <FileText className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-semibold text-slate-700">No Operational Reports Found</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click &apos;New Daily Report&apos; to create your first operational record.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                      <th className="py-2.5 px-3 min-w-[110px]">Report No</th>
                      <th className="py-2.5 px-3 min-w-[85px]">Date</th>
                      <th className="py-2.5 px-3 min-w-[130px]">Customer</th>
                      <th className="py-2.5 px-3 min-w-[120px]">Job No</th>
                      <th className="py-2.5 px-3 min-w-[120px]">Booking / DO</th>
                      <th className="py-2.5 px-3 min-w-[140px]">Containers</th>
                      <th className="py-2.5 px-3 min-w-[90px]">Operator</th>
                      <th className="py-2.5 px-3 text-center min-w-[80px]">Status</th>
                      <th className="py-2.5 px-3 text-center min-w-[90px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {records.map((r) => {
                      const contList = r.containers || [];
                      const isDraft = r.status === 'DRAFT';
                      return (
                        <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-2.5 px-3 font-mono font-bold text-blue-900">
                            {r.entryNumber}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {r.operationDate ? r.operationDate.slice(0, 10) : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 font-medium truncate max-w-[150px]">
                            {r.customerName || r.exporterName || '-'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {r.jobNumber || r.meta?.jobNumber || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            <div>{r.bookingNumber || r.meta?.bookingNumber || '-'}</div>
                            {r.doNumber && (
                              <div className="text-[10px] text-slate-400">DO: {r.doNumber}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {contList.length > 0 ? (
                              <div className="space-y-0.5">
                                <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                                  {contList.length} Container{contList.length > 1 ? 's' : ''}
                                </span>
                                <div className="text-[10px] font-mono text-slate-600 truncate max-w-[130px]">
                                  {contList[0]?.containerNumber}{' '}
                                  {contList.length > 1 ? `+${contList.length - 1} more` : ''}
                                </div>
                              </div>
                            ) : (
                              <span className="font-mono text-slate-700">{r.containerNumber || '-'}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 text-[11px]">
                            {r.operatorName || r.createdByName || 'Operator'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                isDraft
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              }`}
                            >
                              {r.status || 'ACTIVE'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {/* View Details */}
                              <button
                                type="button"
                                onClick={() => setViewRecord(r)}
                                className="p-1 rounded text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                                title="View Details"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>

                              {/* Edit */}
                              <button
                                type="button"
                                onClick={() => handleEditRecord(r)}
                                className="p-1 rounded text-slate-500 hover:text-amber-700 hover:bg-amber-50 transition-colors"
                                title="Edit Record"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              {/* Delete */}
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmRecord(r)}
                                className="p-1 rounded text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                                title="Delete Record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* View Details Modal */}
      {viewRecord && (
        <Modal
          isOpen={!!viewRecord}
          onClose={() => setViewRecord(null)}
          title={`Daily Operational Report #${viewRecord.entryNumber}`}
          subtitle={`Recorded by ${viewRecord.operatorName || viewRecord.createdByName || 'Operator'} on ${
            viewRecord.operationDate ? viewRecord.operationDate.slice(0, 10) : ''
          }`}
          size="4xl"
        >
          <div className="space-y-4">
            {/* 14 Points Summary Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">1. Serial Number</span>
                <span className="font-bold text-slate-900 font-mono">{viewRecord.entryNumber}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">2. Job Number</span>
                <span className="font-bold text-slate-900 font-mono">{viewRecord.jobNumber || viewRecord.meta?.jobNumber || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">3. Customer</span>
                <span className="font-bold text-slate-900">{viewRecord.customerName || viewRecord.exporterName || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">3. Operator</span>
                <span className="font-bold text-slate-900">{viewRecord.operatorName || viewRecord.createdByName || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">4. Shipment</span>
                <span className="text-slate-800">{viewRecord.shipment || viewRecord.meta?.shipment || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">4. Location / CFS</span>
                <span className="text-slate-800">{viewRecord.cfsLocation || viewRecord.meta?.cfsLocation || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">5. Booking Number</span>
                <span className="text-slate-800 font-mono">{viewRecord.bookingNumber || viewRecord.meta?.bookingNumber || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">6. DO Number</span>
                <span className="text-slate-800 font-mono">{viewRecord.doNumber || viewRecord.meta?.doNumber || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">13. Invoice CFS</span>
                <span className="text-slate-800">{viewRecord.invoiceCfs || viewRecord.meta?.invoiceCfs || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">14. MSK Invoice No</span>
                <span className="text-slate-800 font-mono">{viewRecord.mskInvoiceNo || viewRecord.meta?.mskInvoiceNo || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">Status</span>
                <span className="font-bold text-blue-700 uppercase">{viewRecord.status || 'ACTIVE'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">Created At</span>
                <span className="text-slate-600">{viewRecord.createdAt ? new Date(viewRecord.createdAt).toLocaleString() : '-'}</span>
              </div>
            </div>

            {/* Containers List */}
            <div>
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                Operational Container Breakdown
              </h3>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">Container No</th>
                      <th className="py-2 px-3">Size / Type</th>
                      <th className="py-2 px-3">Seal No</th>
                      <th className="py-2 px-3">Empty In</th>
                      <th className="py-2 px-3">Carting</th>
                      <th className="py-2 px-3">Stuffing</th>
                      <th className="py-2 px-3">Gate In</th>
                      <th className="py-2 px-3">Gate Out</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(viewRecord.containers && viewRecord.containers.length > 0
                      ? viewRecord.containers
                      : [
                          {
                            containerNumber: viewRecord.containerNumber,
                            size: viewRecord.containerSize,
                            type: viewRecord.containerType,
                            sealNumber: viewRecord.sealNumber,
                            emptyInDate: viewRecord.emptyInDate,
                            cartingDate: viewRecord.cartingDate,
                            stuffingDate: viewRecord.stuffingDate,
                            gateInDate: viewRecord.gateInDate,
                            gateOutDate: viewRecord.gateOutDate,
                          },
                        ]
                    ).map((c, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="py-2 px-3 text-slate-400 font-bold">{i + 1}</td>
                        <td className="py-2 px-3 font-mono font-bold text-slate-900">{c.containerNumber || '-'}</td>
                        <td className="py-2 px-3">{c.size} {c.type}</td>
                        <td className="py-2 px-3 font-mono text-slate-600">{c.sealNumber || '-'}</td>
                        <td className="py-2 px-3 text-slate-600">{c.emptyInDate ? c.emptyInDate.slice(0, 10) : '-'}</td>
                        <td className="py-2 px-3 text-slate-600">{c.cartingDate ? c.cartingDate.slice(0, 10) : '-'}</td>
                        <td className="py-2 px-3 text-slate-600">{c.stuffingDate ? c.stuffingDate.slice(0, 10) : '-'}</td>
                        <td className="py-2 px-3 text-slate-600">{c.gateInDate ? c.gateInDate.slice(0, 10) : '-'}</td>
                        <td className="py-2 px-3 text-slate-600">{c.gateOutDate ? c.gateOutDate.slice(0, 10) : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setViewRecord(null)}
                className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmRecord && (
        <Modal
          isOpen={!!deleteConfirmRecord}
          onClose={() => setDeleteConfirmRecord(null)}
          title="Confirm Deletion"
          subtitle={`Are you sure you want to delete report #${deleteConfirmRecord.entryNumber}?`}
          size="sm"
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              This action cannot be undone. Operational records tied to issued invoices cannot be deleted.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteConfirmRecord(null)}
                disabled={deleting}
                className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded text-xs font-semibold hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteRecord}
                disabled={deleting}
                className="px-4 py-1.5 bg-rose-600 text-white rounded text-xs font-semibold hover:bg-rose-700 flex items-center gap-1.5"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
