import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AuthController } from '../controllers/authController.js';
import { GSTController } from '../controllers/gstController.js';
import { PartyController } from '../controllers/partyController.js';
import { ExporterController } from '../controllers/exporterController.js';
import { JobController } from '../controllers/jobController.js';
import { ContainerController } from '../controllers/containerController.js';
import { ChargeController } from '../controllers/chargeController.js';
import { InvoiceController } from '../controllers/invoiceController.js';
import { PaymentController } from '../controllers/paymentController.js';
import { ReportController } from '../controllers/reportController.js';
import { WhatsAppController } from '../controllers/whatsAppController.js';
import { SettingsController } from '../controllers/settingsController.js';
import { TemplateController } from '../controllers/templateController.js';
import { SearchController } from '../controllers/searchController.js';
import { AuditController } from '../controllers/auditController.js';
import { DataEntryController } from '../controllers/dataEntryController.js';
import { CartingController } from '../controllers/cartingController.js';
import { EmailService } from '../services/emailService.js';

const router = Router();

// Public Auth routes
router.post('/auth/login', AuthController.login);
router.post('/auth/logout', AuthController.logout);

// GSTIN Lookup (Public Search & Verification)
router.post('/gst/lookup', GSTController.lookup);
router.get('/gst/lookup', GSTController.lookup);

// Calculation Engines (Public for live wizard calculations)
router.post('/containers/calculate-dates', ContainerController.calculateDates);
router.post('/invoices/calculate', InvoiceController.calculate);

// WhatsApp Webhook (Meta verified)
router.get('/whatsapp/webhook', WhatsAppController.webhookGet);
router.post('/whatsapp/webhook', WhatsAppController.webhookPost);

// Direct Public Bill PDF Opening (Scan QR -> Native Mobile PDF Viewer)
// Exactly matches requirement: Scan QR -> Original Bill PDF opens directly in phone viewer
router.get('/bills/:token', InvoiceController.streamDirectBillPdf);
router.get('/bills/:token.pdf', InvoiceController.streamDirectBillPdf);
router.get('/bill/:token', InvoiceController.streamDirectBillPdf);
router.get('/bill/:token.pdf', InvoiceController.streamDirectBillPdf);
router.get('/verify-bill/:token/pdf', InvoiceController.streamDirectBillPdf);
router.get('/verify-bill/:token', InvoiceController.verifyBill);

// Legacy routes -> Stream original bill PDF directly
router.get('/credit-notes/verify/:token', InvoiceController.streamDirectBillPdf);
router.get('/invoices/verify/:token', InvoiceController.streamDirectBillPdf);
router.get('/ht-bills/verify/:token', InvoiceController.streamDirectBillPdf);
router.get('/empty-containers/verify/:token', InvoiceController.streamDirectBillPdf);

// Authenticated Routes
router.use(authenticate);

// Current User & Admin User Management
router.get('/auth/me', AuthController.getMe);
router.get('/auth/users', requireRole(['ADMIN']), AuthController.listUsers);
router.post('/auth/users', requireRole(['ADMIN']), AuthController.createUser);
router.put('/auth/users/:id', requireRole(['ADMIN']), AuthController.updateUser);
router.post('/auth/change-password', AuthController.changePassword);

// Dedicated Operational Data Entry Module (Shared live access across Admin, Operations, Accounts & Operators)
const DATA_ENTRY_ROLES: ('ADMIN' | 'DATA_ENTRY' | 'OPERATIONS' | 'ACCOUNT_MANAGER' | 'BILLING')[] = [
  'ADMIN',
  'DATA_ENTRY',
  'OPERATIONS',
  'ACCOUNT_MANAGER',
  'BILLING',
];

router.get('/data-entry/operational-context', requireRole(DATA_ENTRY_ROLES), DataEntryController.getOperationalContext);
router.get('/data-entry/next-number', requireRole(DATA_ENTRY_ROLES), DataEntryController.getNextNumber);
router.get('/data-entry/reference-data', requireRole(DATA_ENTRY_ROLES), DataEntryController.getReferenceData);
router.get('/data-entry/export-excel', requireRole(DATA_ENTRY_ROLES), DataEntryController.exportExcel);
router.post('/data-entry/export-excel', requireRole(DATA_ENTRY_ROLES), DataEntryController.exportExcelPost);
router.get('/data-entry/export/csv', requireRole(DATA_ENTRY_ROLES), DataEntryController.exportCsv);
router.post('/data-entry', requireRole(DATA_ENTRY_ROLES), DataEntryController.create);
router.get('/data-entry', requireRole(DATA_ENTRY_ROLES), DataEntryController.getAll);
router.get('/data-entry/:id', requireRole(DATA_ENTRY_ROLES), DataEntryController.getById);
router.put('/data-entry/:id', requireRole(DATA_ENTRY_ROLES), DataEntryController.update);
router.delete('/data-entry/:id', requireRole(['ADMIN', 'DATA_ENTRY', 'OPERATIONS']), DataEntryController.delete);
router.post('/data-entry/:id/email', requireRole(DATA_ENTRY_ROLES), DataEntryController.sendEmail);

// Carting Details Data Entry (Admin, Data Entry Operator, Account Manager)
router.get('/carting-details/reference-data', requireRole(['ADMIN', 'DATA_ENTRY', 'ACCOUNT_MANAGER']), CartingController.getReferenceData);
router.get('/carting-details/next-number', requireRole(['ADMIN', 'DATA_ENTRY', 'ACCOUNT_MANAGER']), CartingController.getNextSrNo);
router.get('/carting-details/next-sr-no', requireRole(['ADMIN', 'DATA_ENTRY', 'ACCOUNT_MANAGER']), CartingController.getNextSrNo);
router.get('/carting-details/export/csv', requireRole(['ADMIN', 'DATA_ENTRY', 'ACCOUNT_MANAGER']), CartingController.exportCsv);
router.post('/carting-details', requireRole(['ADMIN', 'DATA_ENTRY', 'ACCOUNT_MANAGER']), CartingController.create);
router.get('/carting-details', requireRole(['ADMIN', 'DATA_ENTRY', 'ACCOUNT_MANAGER']), CartingController.getAll);
router.get('/carting-details/:id', requireRole(['ADMIN', 'DATA_ENTRY', 'ACCOUNT_MANAGER']), CartingController.getById);
router.put('/carting-details/:id', requireRole(['ADMIN', 'DATA_ENTRY', 'ACCOUNT_MANAGER']), CartingController.update);
router.delete('/carting-details/:id', requireRole(['ADMIN', 'DATA_ENTRY']), CartingController.delete);

// Parties (Read access across roles for operational linking; financial/master edits restricted)
router.get('/parties', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), PartyController.getAll);
router.get('/parties/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), PartyController.getById);
router.post('/parties', requireRole(['ADMIN', 'BILLING', 'OPERATIONS', 'ACCOUNT_MANAGER']), PartyController.create);
router.put('/parties/:id', requireRole(['ADMIN', 'BILLING', 'OPERATIONS', 'ACCOUNT_MANAGER']), PartyController.update);
router.post('/parties/:id/archive', requireRole(['ADMIN', 'ACCOUNT_MANAGER']), PartyController.archive);
router.post('/parties/:id/restore', requireRole(['ADMIN', 'ACCOUNT_MANAGER']), PartyController.restore);
router.delete('/parties/:id', requireRole(['ADMIN']), PartyController.delete);
router.get('/parties/:id/rates', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS']), PartyController.getPartyRates);
router.put('/parties/:id/rates', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), PartyController.updatePartyRates);
router.post('/parties/:id/resolve-rates', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS']), PartyController.resolveRates);
router.get('/parties/:id/charges', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS']), PartyController.getCharges);
router.post('/parties/:id/charges', requireRole(['ADMIN', 'BILLING', 'ACCOUNT_MANAGER']), PartyController.saveCharge);
router.delete('/parties/:id/charges/:chargeId', requireRole(['ADMIN', 'BILLING']), PartyController.deleteCharge);

// Exporters (Shared with Data Entry Operators for daily operations)
router.get('/exporters', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), ExporterController.getAll);
router.post('/exporters', requireRole(['ADMIN', 'BILLING', 'OPERATIONS', 'ACCOUNT_MANAGER', 'DATA_ENTRY']), ExporterController.create);
router.put('/exporters/:id', requireRole(['ADMIN', 'BILLING', 'OPERATIONS', 'ACCOUNT_MANAGER', 'DATA_ENTRY']), ExporterController.update);
router.post('/exporters/:id/archive', requireRole(['ADMIN', 'ACCOUNT_MANAGER']), ExporterController.archive);
router.post('/exporters/:id/restore', requireRole(['ADMIN', 'ACCOUNT_MANAGER']), ExporterController.restore);
router.delete('/exporters/:id', requireRole(['ADMIN']), ExporterController.delete);

// Jobs & Shipments (Shared with Data Entry Operators for daily operations)
router.get('/jobs', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), JobController.getAll);
router.get('/jobs/next-number', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), JobController.getNextNumber);
router.get('/jobs/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), JobController.getById);
router.post('/jobs', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), JobController.create);
router.put('/jobs/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), JobController.update);
router.delete('/jobs/:id', requireRole(['ADMIN']), JobController.delete);

// Containers (Shared with Data Entry Operators for yard/stuffing operations)
router.get('/containers', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), ContainerController.getAll);
router.get('/containers/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), ContainerController.getById);
router.post('/containers', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), ContainerController.create);
router.put('/containers/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS', 'DATA_ENTRY']), ContainerController.update);
router.delete('/containers/:id', requireRole(['ADMIN']), ContainerController.delete);
router.post('/containers/calculate-dates', ContainerController.calculateDates);

// Charges & Rates
router.get('/charges', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING']), ChargeController.getAll);
router.post('/charges/sync-ht-presets', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), ChargeController.syncHtPresets);
router.post('/charges', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), ChargeController.create);
router.put('/charges/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), ChargeController.update);
router.delete('/charges/:id', requireRole(['ADMIN']), ChargeController.delete);

// Invoices (Strictly restricted from Data Entry Operators)
router.get('/invoices', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING']), InvoiceController.getAll);
router.get('/invoices/suggestions', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS']), InvoiceController.getSuggestions);
router.get('/invoices/bill-types', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS']), InvoiceController.getBillTypes);
router.post('/invoices/bill-types', requireRole(['ADMIN', 'ACCOUNT_MANAGER']), InvoiceController.createBillType);
router.get('/invoices/next-number', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), InvoiceController.getNextInvoiceNumber);
router.get('/invoices/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING']), InvoiceController.getById);
router.post('/invoices/calculate', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), InvoiceController.calculate);
router.post('/invoices', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), InvoiceController.create);
router.put('/invoices/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), InvoiceController.update);
router.post('/invoices/:id/correct-number', requireRole(['ADMIN']), InvoiceController.correctNumber);
router.get('/invoices/:id/documents', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING']), InvoiceController.listDocuments);
router.get('/invoices/:id/documents/:docId/pdf', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING']), InvoiceController.downloadDocumentById);
router.post('/invoices/:id/finalize', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), InvoiceController.finalize);
router.post('/invoices/:id/cancel', requireRole(['ADMIN', 'ACCOUNT_MANAGER']), InvoiceController.cancel);
router.post('/invoices/:id/restore', requireRole(['ADMIN']), InvoiceController.restore);
router.delete('/invoices/:id', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), InvoiceController.delete);
router.get('/invoices/:id/pdf', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING']), InvoiceController.getPdf);
router.post('/invoices/:id/email', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS']), InvoiceController.sendEmail);
router.get('/email/status', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING', 'OPERATIONS']), (_req, res) => {
  res.json(EmailService.getStatus());
});

// Payments (Strictly restricted from Data Entry Operators; reversal & test deletion reserved for ADMIN)
router.get('/payments/outstanding', requireRole(['ADMIN', 'ACCOUNTANT', 'ACCOUNT_MANAGER', 'BILLING']), PaymentController.getPartyOutstanding);
router.get('/payments', requireRole(['ADMIN', 'ACCOUNTANT', 'ACCOUNT_MANAGER', 'BILLING']), PaymentController.getAll);
router.get('/payments/:id', requireRole(['ADMIN', 'ACCOUNTANT', 'ACCOUNT_MANAGER', 'BILLING']), PaymentController.getById);
router.post('/payments', requireRole(['ADMIN', 'ACCOUNTANT', 'ACCOUNT_MANAGER', 'BILLING']), PaymentController.record);
router.put('/payments/:id', requireRole(['ADMIN']), PaymentController.update);
router.post('/payments/:id/reverse', requireRole(['ADMIN']), PaymentController.reverse);
router.delete('/payments/:id', requireRole(['ADMIN']), PaymentController.delete);

// Reports & Dashboard (Strictly restricted from Data Entry Operators)
router.get('/reports/dashboard', requireRole(['ADMIN', 'BILLING', 'ACCOUNT_MANAGER', 'ACCOUNTANT']), ReportController.getDashboardStats);
router.get('/reports/party-billing', requireRole(['ADMIN', 'BILLING', 'ACCOUNT_MANAGER', 'ACCOUNTANT']), ReportController.getPartyBillingReport);
router.get('/reports/gst', requireRole(['ADMIN', 'BILLING', 'ACCOUNT_MANAGER', 'ACCOUNTANT']), ReportController.getGstReport);

// WhatsApp Integration
router.post('/whatsapp/send', requireRole(['ADMIN', 'BILLING', 'OPERATIONS']), WhatsAppController.sendMessage);
router.get('/whatsapp/messages', requireRole(['ADMIN', 'BILLING']), WhatsAppController.listMessages);
router.get('/whatsapp/templates', requireRole(['ADMIN', 'BILLING']), WhatsAppController.listTemplates);
router.get('/whatsapp/test-connection', requireRole(['ADMIN']), WhatsAppController.testConnection);

// Company & Billing Settings (Admin Only for Updates)
router.get('/settings', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT']), SettingsController.getSettings);
router.put('/settings', requireRole(['ADMIN']), SettingsController.updateSettings);

// Cloud-Managed Declarative Document Template Config (per billType, versioned with ETag/304)
router.get('/templates/active/:billType', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'ACCOUNTANT', 'BILLING', 'OPERATIONS']), TemplateController.getActiveTemplate);

// Global Search (Admin & Account Manager)
router.get('/search', requireRole(['ADMIN', 'ACCOUNT_MANAGER', 'BILLING']), SearchController.globalSearch);

// Audit Logs (Admin Only)
router.get('/audit', requireRole(['ADMIN', 'VIEWER']), AuditController.list);

export default router;
