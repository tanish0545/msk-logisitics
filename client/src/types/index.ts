export type UserRole = 'ADMIN' | 'ACCOUNT_MANAGER' | 'DATA_ENTRY' | 'BILLING' | 'OPERATIONS' | 'ACCOUNTANT' | 'VIEWER';

export interface DataEntryContainerItem {
  id?: string;
  containerNumber: string;
  size: string;
  type: string;
  sealNumber?: string;
  emptyInDate?: string;
  cartingDate?: string;
  stuffingDate?: string;
  gateInDate?: string;
  gateOutDate?: string;
  status?: string;
  remarks?: string;
}

export interface DataEntryRecord {
  id: string;
  entryNumber: string;
  operationType: 'CARTING' | 'STUFFING' | 'CARTING_AND_STUFFING' | 'DAILY_REPORT' | string;
  operationDate: string;
  containerType: string;
  containerSize: string;
  containerNumber: string;
  sealNumber: string;
  movementType: 'IN' | 'OUT' | string;
  shippingLine: string;
  exporterName: string;
  exporterId?: string | null;
  remarks?: string | null;
  status: string;
  createdById: string;
  createdByName: string;
  updatedById?: string | null;
  updatedByName?: string | null;
  emailSentCount: number;
  lastEmailSentAt?: string | null;
  lastEmailRecipient?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;

  // 14 Operational Fields & Multi-Container Extensions
  jobNumber?: string;
  jobDate?: string;
  jobId?: string | null;
  partyId?: string | null;
  customerName?: string;
  operatorId?: string | null;
  operatorName?: string;
  shipment?: string;
  location?: string;
  cfsLocation?: string;
  bookingNumber?: string;
  doNumber?: string;
  size?: string;
  type?: string;
  emptyInDate?: string;
  cartingDate?: string;
  stuffingDate?: string;
  gateInDate?: string;
  gateOutDate?: string;
  invoiceCfs?: string;
  mskInvoiceNo?: string;
  containers?: DataEntryContainerItem[];
  field1Label?: string;
  field4Label?: string;
  field12Label?: string;
  meta?: any;
}

export interface DataEntryReferenceData {
  containerSizes: string[];
  containerTypes: string[];
  cargoTypes?: string[];
  movementTypes: string[];
  operationTypes: string[];
  shippingLines: string[];
  exporters: { id: string; name: string }[];
  cfsLocations?: string[];
}

export interface OperationalContextData {
  parties: { id: string; legalName: string; tradeName?: string | null; gstin?: string | null; city?: string | null; state?: string | null }[];
  exporters?: { id: string; name: string; iecCode?: string | null; email?: string | null; phone?: string | null }[];
  jobs: { id: string; jobNumber: string; partyId: string; party?: { id: string; legalName: string; tradeName?: string | null; gstin?: string | null } | null; shipmentRef?: string | null; bookingDetails?: string | null; port?: string | null; destination?: string | null; createdAt: string }[];
  containers?: { id: string; containerNumber: string; size?: string | null; type?: string | null; partyId?: string | null; jobId?: string | null }[];
  invoices: { id: string; invoiceNumber: string; partyId: string; jobId?: string | null; billType: string; grandTotal: number; invoiceDate: string }[];
  users: { id: string; name: string; email: string; role: string }[];
  shippingLines?: string[];
  containerSizes: string[];
  containerTypes: string[];
  cargoTypes?: string[];
  cfsLocations: string[];
}

export interface CartingRecord {
  id: string;
  srNo: string;
  srNoInt?: number;
  jobNo: string;
  shippingBillNo: string;
  date: string;
  shipper: string;
  consignee: string;
  cha: string;
  packages: string;
  weight: number;
  weightUnit: string;
  commodity: string;
  partyId?: string | null;
  party?: { id: string; legalName: string; tradeName?: string; gstin?: string } | null;
  partyName: string;
  agent: string;
  remarks?: string | null;
  status: string;
  createdById: string;
  createdByName: string;
  updatedById?: string | null;
  updatedByName?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartingReferenceData {
  parties: { id: string; name: string; gstin?: string }[];
  shippers: string[];
  consignees: string[];
  chas: string[];
  agents: string[];
  commodities: string[];
  weightUnits: string[];
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarUrl?: string;
  createdAt?: string;
  active?: boolean;
}

export type Currency = 'INR' | 'USD';

export type BillType = 'EMPTY_CONTAINER' | 'CREDIT_NOTE' | 'HT_BILL' | 'FORWARDING' | 'CLEARANCE_BILL' | 'OTHER' | 'TAX_INVOICE' | 'PROFORMA';

export type HtSubtype = 'HT_BILL' | 'Proforma' | 'PERFORMO';

export interface BillTypeOption {
  id: BillType;
  label: string;
  subtitle: string;
  orderNumber: number;
  badge?: string;
}

export const BILL_TYPE_LIST: BillTypeOption[] = [
  {
    id: 'EMPTY_CONTAINER',
    label: 'Empty Container Bill',
    subtitle: 'Container movement, positioning, lift-on/off & yard operations',
    orderNumber: 1,
    badge: 'Bill 1',
  },
  {
    id: 'CREDIT_NOTE',
    label: 'Credit Note Bill',
    subtitle: 'Billing adjustments, rate credits, allowances & invoice revisions',
    orderNumber: 2,
    badge: 'Bill 2',
  },
  {
    id: 'HT_BILL',
    label: 'H & T Bill',
    subtitle: 'Haulage, local transport carting, stuffing & trailer movements',
    orderNumber: 3,
    badge: 'Bill 3',
  },
  {
    id: 'FORWARDING',
    label: 'Forwarding Bill',
    subtitle: 'Freight forwarding, shipping line charges & terminal documentation',
    orderNumber: 4,
    badge: 'Bill 4',
  },
  {
    id: 'CLEARANCE_BILL',
    label: 'Clearance Bill',
    subtitle: 'Customs clearance, Shipping Bill, MBL/HBL, duty/agency & logistics charges',
    orderNumber: 5,
    badge: 'Bill 5',
  },
  {
    id: 'OTHER',
    label: 'Other',
    subtitle: 'Tax invoices, general commercial billing & custom document formats',
    orderNumber: 6,
    badge: 'Bill 6',
  },
];

export interface OtherBillTypeOption {
  id: BillType;
  label: string;
  subtitle: string;
  orderNumber: number;
  badge?: string;
}

export const OTHER_BILL_TYPE_LIST: OtherBillTypeOption[] = [
  {
    id: 'TAX_INVOICE',
    label: 'Tax Invoice',
    subtitle: 'Conventional commercial tax invoice for general logistics & transport services',
    orderNumber: 1,
    badge: 'Standard',
  },
];

export type BillFormatId = 'format-1' | 'format-2' | 'format-3' | 'format-4' | 'format-5';

export interface BillFormatOption {
  id: BillFormatId;
  name: string;
  description: string;
  isReady: boolean;
  referenceTag: string;
}

export const BILL_FORMAT_SLOTS: BillFormatOption[] = [
  {
    id: 'format-1',
    name: 'Standard Tax Invoice',
    description: 'Container & particulars billing table, itemized GST breakdown & bank remittance details.',
    isReady: true,
    referenceTag: 'Tax Invoice',
  },
  {
    id: 'format-2',
    name: 'Empty Container Bill',
    description: 'Empty container movement, lift-on/off & yard transport billing.',
    isReady: true,
    referenceTag: 'Empty Bill',
  },
  {
    id: 'format-3',
    name: 'Credit Note',
    description: 'Rate adjustment, billing revision & GST credit note.',
    isReady: true,
    referenceTag: 'Credit Note',
  },
  {
    id: 'format-4',
    name: 'H & T / Proforma Bill',
    description: 'Handling, local transport carting & Proforma logistics billing.',
    isReady: true,
    referenceTag: 'H & T Bill',
  },
  {
    id: 'format-5',
    name: 'Forwarding Bill',
    description: 'Freight forwarding, ocean BL documentation & liner charges.',
    isReady: true,
    referenceTag: 'Forwarding Bill',
  },
];

export interface CompanySettings {
  id: string;
  companyName: string;
  tradeName: string;
  gstin: string;
  pan: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  website: string;
  logoUrl?: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  invoiceNumberingConfig?: InvoiceNumberingConfig;
  bankName: string;
  bankAccountNo: string;
  bankIfsc: string;
  bankBranch: string;
  termsAndConditions: string;
  invoiceNotes: string;
  freeEmptyGroundDays: number;
  freeLoadedGroundDays: number;
  cgstDefaultRate: number;
  sgstDefaultRate: number;
  igstDefaultRate: number;
  defaultCurrency?: Currency;
  tan?: string;
  isoLogoUrl?: string;
  signatureUrl?: string;
  bankAccountName?: string;
  invoiceTitle?: string;
  isWhatsappMock: boolean;
  isGstMock: boolean;
}

export interface Party {
  id: string;
  legalName: string;
  tradeName?: string;
  gstin: string;
  pan?: string;
  gstStatus: string;
  registeredAddress: string;
  address?: string;
  billingAddress?: string;
  shippingAddress?: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  contactPerson?: string;
  mobile?: string;
  email?: string;
  vendorCode?: string;
  notes?: string;
  isGstVerified: boolean;
  gstVerifiedAt?: string;
  hasManualOverride: boolean;
  isActive?: boolean;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  invoicesCount?: number;
  activeInvoicesCount?: number;
  cancelledInvoicesCount?: number;
  partyCharges?: PartyCharge[];
  jobsCount?: number;
  containersCount?: number;
  paymentsCount?: number;
  postedPaymentsCount?: number;
  reversedPaymentsCount?: number;
  cartingRecordsCount?: number;
  exportersCount?: number;
  dataEntryRecordsCount?: number;
  totalBilled?: number;
  outstanding?: number;
  contacts?: PartyContact[];
  addresses?: PartyAddress[];
  invoices?: Invoice[];
  jobs?: Job[];
  containers?: Container[];
  payments?: Payment[];
}

export interface PartyContact {
  id: string;
  partyId: string;
  name: string;
  designation?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  isPrimary: boolean;
}

export interface PartyAddress {
  id: string;
  partyId: string;
  label: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  isDefault: boolean;
}

export interface Exporter {
  id: string;
  name: string;
  gstin?: string;
  iecCode?: string;
  address?: string;
  city?: string;
  state?: string;
  stateCode?: string;
  pincode?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  notes?: string;
  partyId?: string | null;
  party?: { id: string; legalName: string; tradeName?: string; gstin?: string; isActive?: boolean } | null;
  isActive?: boolean;
  archivedAt?: string | null;
  createdAt?: string;
  _count?: { jobs: number; containers: number; invoices: number; dataEntryRecords?: number };
}

export type JobFormatType = 'FORMAT_1' | 'FORMAT_2' | 'FORMAT_3';

export interface Job {
  id: string;
  jobNumber: string;
  formatType?: JobFormatType | string;
  partyId?: string | null;
  party?: Party | null;
  exporterId?: string;
  exporter?: Exporter;
  sbNumber?: string;
  bookingDetails?: string;
  shipmentRef?: string;
  shipmentDate?: string;
  port?: string;
  destination?: string;
  remarks?: string;
  status: 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  createdAt: string;
  containers?: Container[];
  _count?: { containers: number; invoices: number };
}

export const CONTAINER_SIZES = ['20', '40'] as const;
export type ContainerSizeType = (typeof CONTAINER_SIZES)[number];

export interface PartyCharge {
  id: string;
  partyId: string;
  chargeMasterId?: string | null;
  chargeMaster?: ChargeMaster | null;
  chargeName: string;
  billFormat: 'ALL' | 'HT_BILL' | 'EMPTY_CONTAINER' | 'FORWARDING' | 'CREDIT_NOTE' | 'PROFORMA';
  description?: string | null;
  rate: number;
  unit: string;
  containerSize?: string | null;
  containerType?: string | null;
  gstRate: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const CONTAINER_TYPES = [
  'HAZ',
  'HC',
  'DV',
  'Open Top',
  'ING/OT',
  'OG',
  'RF',
  'FR',
  'BBK',
  'Hard Top',
] as const;
export type ContainerSpecType = (typeof CONTAINER_TYPES)[number];

export interface Container {
  id: string;
  containerNumber: string;
  size: string;
  type: string;
  partyId?: string | null;
  party?: Party | null;
  jobId?: string;
  job?: Job;
  exporterId?: string;
  exporter?: Exporter;
  cartingDate?: string;
  emptyGateInDate?: string;
  stuffingDate?: string;
  lddOutDate?: string;
  emptyGroundRentDays: number;
  daysAfterCarting: number;
  loadedGroundDays: number;
  isOverride: boolean;
  overrideReason?: string;
  htCharges: number;
  logisticsCharges: number;
  emptyTransportCharges: number;
  otherCharges: number;
  status: string;
  remarks?: string;
  createdAt: string;
}

export interface ChargeMaster {
  id: string;
  code: string;
  name: string;
  category: string;
  hsnSacCode: string;
  unit: string;
  defaultRate: number;
  gstRate: number;
  isActive: boolean;
  description?: string;
}

export interface InvoiceItem {
  id?: string;
  invoiceId?: string;
  containerId?: string | null;
  containerNumber?: string | null;
  containerSize?: string | null;
  chargeMasterId?: string | null;
  srNo: number;
  description: string;
  hsnSacCode: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  discount: number;
  taxableValue: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  totalAmount: number;
}

export interface InvoiceWaraiVehicle {
  id?: string;
  invoiceId?: string;
  srNo: number;
  vehicleNumber: string;
  capacity: string;
  hsnSacCode: string;
  quantity: number;
  rate: number;
  amount: number;
}

export interface InvoiceContainer {
  id?: string;
  invoiceId?: string;
  srNo?: number;
  containerId?: string | null;
  containerNumber: string;
  size: string;
  containerSize?: string;
  type: string;
  cargoType?: string;
  packages?: string;
  grossWeight?: string;
  cartingDate?: string;
  emptyGateInDate?: string;
  stuffingDate?: string;
  movementDate?: string;
  lddOutDate?: string;
  bookingRef?: string;
  workNumber?: string;
  emptyGroundDays: number;
  daysAfterCarting?: number;
  loadedGroundDays: number;
  htCharges?: number;
  logisticsCharges?: number;
  emptyTransportCharges?: number;
  mtInCfs?: string;
  mtOutCfs?: string;
}

export interface InvoiceShippingBill {
  id?: string;
  invoiceId?: string;
  srNo: number;
  sbNumber: string;
  sbDate?: string;
  packages?: string;
  cartingWeight?: string;
  area?: string;
  cartingDate?: string;
  stuffingDate?: string;
  cargoDescription?: string;
  storageDays?: number | string;
  vehicleNumber?: string;
  amount?: number | string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  issueDate?: string;
  dueDate?: string;
  partyId: string;
  party?: Party;
  exporterId?: string;
  exporter?: Exporter;
  jobId?: string;
  job?: Job;
  status: 'DRAFT' | 'UNDER_REVIEW' | 'FINALIZED' | 'FINAL' | 'SENT' | 'PAID' | 'PARTIALLY_PAID' | 'OVERDUE' | 'CANCELLED';
  currency?: Currency;
  templateId?: BillFormatId;
  billType?: BillType | 'STANDARD';
  headerBillType?: string | null;
  copyType?: string | null;
  remarks?: string | null;
  originalInvoiceId?: string;
  originalInvoiceNumber?: string;
  originalInvoiceDate?: string;
  reasonForCredit?: string;
  verificationToken?: string;
  vesselVoyage?: string;
  mblHbl?: string;
  portOfLoading?: string;
  portOfDischarge?: string;
  placeOfSupply?: string;
  billToName: string;
  billToGstin: string;
  billToPan?: string;
  billToAddress: string;
  billToState: string;
  billToStateCode: string;
  consigneeName?: string;
  consigneeAddress?: string;
  exporterName?: string;
  shippingBillNo?: string;
  fromCfs?: string;
  toCfs?: string;
  sbNumbers?: string;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  isInterState: boolean;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  totalGst: number;
  roundOff: number;
  grandTotal: number;
  amountInWords?: string;
  paidAmount: number;
  tdsAmount?: number;
  balanceAmount: number;
  balance?: number;
  terms?: string;
  notes?: string;
  finalizedAt?: string;
  finalizedBy?: string;
  createdAt: string;
  updatedAt?: string;
  waraiInsertAfter?: number | null;
  waraiVehicles?: InvoiceWaraiVehicle[];
  items?: InvoiceItem[];
  containers?: InvoiceContainer[];
  shippingBills?: InvoiceShippingBill[];
  payments?: Payment[];
  whatsAppMessages?: WhatsAppMessage[];
  _count?: { items: number; payments: number };
}

export interface Payment {
  id: string;
  invoiceId: string;
  invoice?: {
    id?: string;
    invoiceNumber: string;
    invoiceDate?: string;
    billType?: string;
    billToName?: string;
    grandTotal: number;
    paidAmount?: number;
    tdsAmount?: number;
    balanceAmount: number;
    currency?: Currency;
    status?: string;
  };
  partyId: string;
  party?: { id?: string; legalName: string; tradeName?: string; gstin: string };
  amount: number;
  tdsRate?: number;
  tdsAmount?: number;
  batchId?: string;
  currency?: Currency;
  paymentDate: string;
  paymentMode: string;
  referenceNumber?: string;
  notes?: string;
  recordedBy?: string;
  status?: 'POSTED' | 'REVERSED' | string;
  reversedAt?: string | null;
  reversedBy?: string | null;
  reversalReason?: string | null;
  isTestRecord?: boolean;
  isEligibleTestRecord?: boolean;
  deleteBlockReason?: string | null;
  createdAt: string;
}

export interface PartyOutstandingSummary {
  partyId: string;
  legalName: string;
  tradeName?: string;
  gstin: string;
  state?: string;
  totalInvoiced: number;
  totalCreditNotes: number;
  totalPaid: number;
  totalTds: number;
  netOutstanding: number;
  invoiceCount: number;
  invoices: Invoice[];
}

export interface WhatsAppMessage {
  id: string;
  recipientPhone: string;
  recipientName?: string;
  invoiceId?: string;
  invoice?: { invoiceNumber: string; grandTotal: number };
  messageType: string;
  templateName?: string;
  status: 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  payloadJson?: string;
  responseJson?: string;
  externalMessageId?: string;
  sentAt: string;
}

export interface WhatsAppTemplate {
  id: string;
  templateName: string;
  category: string;
  language: string;
  bodyText: string;
  headerText?: string;
  footerText?: string;
  parameters?: string;
  isActive: boolean;
}

export interface AuditLog {
  id: string;
  userId?: string;
  userName?: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  oldValuesJson?: string;
  newValuesJson?: string;
  ipAddress?: string;
  createdAt: string;
}

export interface GSTVerificationResult {
  isValid: boolean;
  gstin: string;
  legalName: string;
  tradeName: string;
  registeredAddress: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  gstStatus: string;
  taxpayerType: string;
  dateOfRegistration?: string;
  partyExists: boolean;
  existingParty?: {
    id: string;
    legalName: string;
    tradeName?: string | null;
    gstin: string;
    invoicesCount: number;
    jobsCount: number;
    containersCount: number;
    outstandingAmount: number;
    billingAddress?: string | null;
  };
  isLiveApi: boolean;
  verificationSource: 'LIVE_GSP' | 'VERIFIED_MOCK_SANDBOX';
  verifiedAt: string;
}

export interface EmailSendParams {
  recipientEmail: string;
  recipientName?: string;
  ccEmail?: string;
  subject?: string;
  customMessage?: string;
  templateId?: BillFormatId;
}

export interface EmailSendResult {
  success: boolean;
  messageId: string;
  recipient: string;
  cc?: string;
  subject: string;
  invoiceNumber: string;
  pdfFilename: string;
  attachmentSizeBytes: number;
  status: 'DELIVERED' | 'QUEUED' | 'SENT' | 'FAILED';
  isMock: boolean;
  error?: string;
}

export interface UpdateInfo {
  version: string;
  releaseName?: string;
  releaseNotes?: string | any[];
  releaseDate?: string | null;
  fileSize?: number | null;
}

export interface DownloadProgress {
  bytesPerSecond: number;
  percent: number;
  transferred: number;
  total: number;
}

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'updated'
  | 'error';

export interface UpdaterStatusPayload {
  status: UpdaterStatus;
  currentVersion?: string;
  latestVersion?: string | null;
  lastCheckedAt?: string | null;
  noReleasePublished?: boolean;
  justUpdatedFrom?: string | null;
  info?: UpdateInfo | null;
  error?: string | null;
  progress?: DownloadProgress | null;
}

export interface CheckUpdateResult {
  success: boolean;
  updateAvailable?: boolean;
  devMode?: boolean;
  noReleasePublished?: boolean;
  version?: string;
  latestVersion?: string | null;
  message?: string;
  info?: UpdateInfo | null;
  error?: string;
}

export interface ElectronAPI {
  isDesktop: boolean;
  platform: string;
  version: string;
  apiBaseUrl?: string;
  getVersion: () => Promise<string>;
  getRuntimeInfo?: () => Promise<{ version: string; apiBaseUrl: string; cloudMode: boolean; cloudOrigin?: string | null; serverPort?: number; databaseConfigured?: boolean }>;
  getUpdaterState?: () => Promise<UpdaterStatusPayload>;
  checkForUpdates: () => Promise<CheckUpdateResult>;
  downloadUpdate: () => Promise<{ success: boolean; error?: string }>;
  installUpdate: () => Promise<void>;
  openPdfBuffer?: (bytes: Uint8Array, fileName: string) => Promise<{ success: boolean; filePath?: string; error?: string; size?: number }>;
  loadOfflineDrafts?: () => Promise<any[]>;
  saveOfflineDrafts?: (drafts: any[]) => Promise<{ success: boolean }>;
  onUpdaterStatus: (callback: (payload: UpdaterStatusPayload) => void) => () => void;
  onDownloadProgress: (callback: (progress: DownloadProgress) => void) => () => void;
}

export type NumberingBillTypeKey =
  | 'TAX_INVOICE'
  | 'HT_BILL'
  | 'EMPTY_CONTAINER'
  | 'CREDIT_NOTE'
  | 'FORWARDING'
  | 'CLEARANCE_BILL'
  | 'PROFORMA';

export type PeriodFormat = 'MonYY' | 'MMMYY' | 'FY' | 'MMYY' | 'YYYY' | 'NONE';
export type SequenceResetMode = 'MONTHLY' | 'YEARLY_FY' | 'NEVER';

export interface InvoiceNumberingRule {
  billType: NumberingBillTypeKey;
  label: string;
  prefix: string;
  code: string;
  padding: number;
  separator1: string;
  codeSeqSeparator: string;
  separator2: string;
  periodFormat: PeriodFormat;
  resetPeriod: SequenceResetMode;
}

export type InvoiceNumberingConfig = Record<NumberingBillTypeKey, InvoiceNumberingRule>;

export const DEFAULT_INVOICE_NUMBERING_CONFIG: InvoiceNumberingConfig = {
  TAX_INVOICE: { billType: 'TAX_INVOICE', label: 'Tax Invoice', prefix: 'MSK', code: 'TI', padding: 4, separator1: '/', codeSeqSeparator: '', separator2: '/', periodFormat: 'MonYY', resetPeriod: 'MONTHLY' },
  HT_BILL: { billType: 'HT_BILL', label: 'H & T Bill', prefix: 'MSK', code: 'HT', padding: 4, separator1: '/', codeSeqSeparator: '', separator2: '/', periodFormat: 'MonYY', resetPeriod: 'MONTHLY' },
  EMPTY_CONTAINER: { billType: 'EMPTY_CONTAINER', label: 'Empty Container Bill', prefix: 'MSK', code: 'EC', padding: 4, separator1: '/', codeSeqSeparator: '', separator2: '/', periodFormat: 'MonYY', resetPeriod: 'MONTHLY' },
  CREDIT_NOTE: { billType: 'CREDIT_NOTE', label: 'Credit Note Bill', prefix: 'MSK', code: 'CN', padding: 4, separator1: '/', codeSeqSeparator: '', separator2: '/', periodFormat: 'MonYY', resetPeriod: 'MONTHLY' },
  FORWARDING: { billType: 'FORWARDING', label: 'Forwarding Bill', prefix: 'MSK', code: 'FWD', padding: 4, separator1: '/', codeSeqSeparator: '', separator2: '/', periodFormat: 'MonYY', resetPeriod: 'MONTHLY' },
  CLEARANCE_BILL: { billType: 'CLEARANCE_BILL', label: 'Clearance Bill', prefix: 'MSK', code: 'CLR', padding: 4, separator1: '/', codeSeqSeparator: '', separator2: '/', periodFormat: 'MonYY', resetPeriod: 'MONTHLY' },
  PROFORMA: { billType: 'PROFORMA', label: 'Proforma Bill (H&T Subtype)', prefix: 'MSK', code: 'PI', padding: 4, separator1: '/', codeSeqSeparator: '', separator2: '/', periodFormat: 'MonYY', resetPeriod: 'MONTHLY' },
};

export function formatInvoiceNumberPreview(rule: InvoiceNumberingRule, sampleDate: Date = new Date(), seq: number = 1): string {
  const d = isNaN(sampleDate.getTime()) ? new Date() : sampleDate;
  const titleMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const upperMonths = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const yr2 = String(d.getFullYear()).slice(-2);
  let period = '';
  if (rule.periodFormat === 'MonYY') period = `${titleMonths[d.getMonth()]}${yr2}`;
  else if (rule.periodFormat === 'MMMYY') period = `${upperMonths[d.getMonth()]}${yr2}`;
  else if (rule.periodFormat === 'FY') period = d.getMonth() >= 3 ? `${d.getFullYear()}-${String(d.getFullYear() + 1).slice(-2)}` : `${d.getFullYear() - 1}-${yr2}`;
  else if (rule.periodFormat === 'MMYY') period = `${String(d.getMonth() + 1).padStart(2, '0')}${yr2}`;
  else if (rule.periodFormat === 'YYYY') period = String(d.getFullYear());
  const padded = String(Math.max(1, seq)).padStart(Math.min(6, Math.max(2, rule.padding || 4)), '0');
  const suffix = period ? `${rule.separator2}${period}` : '';
  return `${rule.prefix || 'MSK'}${rule.separator1}${rule.code || 'INV'}${rule.codeSeqSeparator}${padded}${suffix}`;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

