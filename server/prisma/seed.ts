import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config(); // fallback to cwd

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import {
  MSK_COMPANY_NAME,
  MSK_REGISTERED_OFFICE_ADDRESS,
  MSK_PHONE,
  MSK_EMAIL,
  MSK_WEBSITE,
  MSK_GSTIN,
  MSK_PAN,
  MSK_TAN,
  MSK_BANK_DETAILS,
  STANDARD_INVOICE_TERMS_TEXT,
} from '../src/constants/company.js';
import { DEFAULT_HT_SERVICE_SPECS, HT_DEFAULT_SAC_CODE } from '../src/constants/htCharges.js';

const prisma = new PrismaClient();

const LEGACY_DEMO_EMAILS = [
  'admin@logibill.com',
  'billing@logibill.com',
  'ops@logibill.com',
  'accountant@logibill.com',
  'viewer@logibill.com',
];

const DEFAULT_BILL_TYPE_OPTIONS = [
  { id: 'bt-default-docks-stuff', label: 'Docks stuff', normalizedKey: 'docks stuff' },
  { id: 'bt-default-buffer', label: 'Buffer', normalizedKey: 'buffer' },
  { id: 'bt-default-on-wheel', label: 'On wheel', normalizedKey: 'on wheel' },
];

async function main() {
  console.log('Starting clean client-ready baseline seeding (no demo/transaction data)...');

  // 1. Company Settings (verified MSK identity, bank details, standard 4-clause T&C, GST defaults)
  await prisma.companySettings.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      companyName: MSK_COMPANY_NAME,
      tradeName: MSK_COMPANY_NAME,
      gstin: MSK_GSTIN,
      pan: MSK_PAN,
      tan: MSK_TAN,
      address: MSK_REGISTERED_OFFICE_ADDRESS,
      city: 'Navi Mumbai',
      state: 'Maharashtra',
      stateCode: '27',
      pincode: '400 614',
      phone: MSK_PHONE,
      email: MSK_EMAIL,
      website: MSK_WEBSITE,
      logoUrl: '/images/msk-logo.png',
      isoLogoUrl: '/images/iso-logo.png',
      invoicePrefix: 'MSK/HT',
      nextInvoiceSeq: 1,
      bankName: MSK_BANK_DETAILS.bankName,
      bankAccountName: MSK_BANK_DETAILS.accountName,
      bankAccountNo: MSK_BANK_DETAILS.accountNo,
      bankIfsc: MSK_BANK_DETAILS.ifsc,
      bankBranch: MSK_BANK_DETAILS.branch,
      termsAndConditions: STANDARD_INVOICE_TERMS_TEXT,
      invoiceNotes: 'Thank you for your business!',
      freeEmptyGroundDays: 3,
      freeLoadedGroundDays: 5,
      cgstDefaultRate: 9.0,
      sgstDefaultRate: 9.0,
      igstDefaultRate: 18.0,
      defaultCurrency: 'INR',
      isWhatsappMock: true,
      isGstMock: true,
    },
  });
  console.log('  [OK] CompanySettings default preserved/initialized.');

  // 2. Ensure at least one verified active ADMIN exists WITHOUT hardcoded default passwords.
  let activeAdmin = await prisma.user.findFirst({
    where: {
      role: 'ADMIN',
      active: true,
      email: { notIn: LEGACY_DEMO_EMAILS },
    },
    select: { id: true, email: true, name: true },
  });

  if (!activeAdmin) {
    const initialEmail = String(process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
    const initialPassword = String(process.env.INITIAL_ADMIN_PASSWORD || '');
    const initialName = String(process.env.INITIAL_ADMIN_NAME || 'MSK System Administrator').trim();

    if (!initialEmail || initialPassword.length < 10) {
      throw new Error(
        'No verified active ADMIN user exists in the database. ' +
          'Set INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD (minimum 10 characters) in your environment ' +
          'before running seed. No publicly known default password will ever be created.'
      );
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(initialPassword, salt);
    activeAdmin = await prisma.user.upsert({
      where: { email: initialEmail },
      update: { role: 'ADMIN', active: true },
      create: {
        email: initialEmail,
        passwordHash,
        name: initialName,
        role: 'ADMIN',
        active: true,
      },
      select: { id: true, email: true, name: true },
    });
    console.log(`  [OK] Provisioned verified active ADMIN account: ${activeAdmin.email}`);
  } else {
    console.log(`  [OK] Preserved existing active ADMIN account: ${activeAdmin.email}`);
  }

  // Remove legacy fabricated demo accounts ONLY after an active verified ADMIN is confirmed.
  const demoUsers = await prisma.user.findMany({
    where: { email: { in: LEGACY_DEMO_EMAILS } },
    select: { id: true, email: true },
  });
  if (demoUsers.length > 0 && activeAdmin) {
    const demoIds = demoUsers.map((u) => u.id);
    await prisma.auditLog.updateMany({
      where: { userId: { in: demoIds } },
      data: { userId: activeAdmin.id },
    });
    const removed = await prisma.user.deleteMany({
      where: { id: { in: demoIds } },
    });
    console.log(`  [OK] Removed ${removed.count} legacy demo login account(s).`);
  }

  // 3. Standard H&T Bill Type options (persistent dropdown defaults)
  for (const opt of DEFAULT_BILL_TYPE_OPTIONS) {
    await prisma.billTypeOption.upsert({
      where: { normalizedKey: opt.normalizedKey },
      update: { isDefault: true },
      create: {
        id: opt.id,
        label: opt.label,
        normalizedKey: opt.normalizedKey,
        isDefault: true,
        isActive: true,
        createdBy: null,
      },
    });
  }
  console.log(`  [OK] Ensured ${DEFAULT_BILL_TYPE_OPTIONS.length} standard BillTypeOption entries.`);

  // 4. Canonical global ChargeMaster structure (original pre-v1.1.4 default rates & SAC/GST preserved)
  const DEFAULT_HT_RATES_BY_CODE: Record<string, number> = {
    'HT-01': 45000,
    'HT-02': 5000,
    'HT-03': 8000,
    'HT-04': 850,
    'HT-05': 4200,
    'HT-06': 0,
    'HT-07': 2800,
    'HT-08': 0,
    'HT-09': 0,
    'HT-10': 0,
    'HT-11': 0,
  };
  for (const spec of DEFAULT_HT_SERVICE_SPECS) {
    await prisma.chargeMaster.upsert({
      where: { code: spec.code },
      update: {},
      create: {
        code: spec.code,
        name: spec.name,
        category: 'HANDLING_TRANSPORT',
        hsnSacCode: HT_DEFAULT_SAC_CODE,
        unit: 'PER_CONTAINER',
        defaultRate: DEFAULT_HT_RATES_BY_CODE[spec.code] ?? 0,
        gstRate: 18.0,
        isActive: true,
        description: `Standard H&T service preset (SAC ${HT_DEFAULT_SAC_CODE})`,
      },
    });
  }
  console.log(`  [OK] Ensured ${DEFAULT_HT_SERVICE_SPECS.length} canonical ChargeMaster presets with original default rates.`);

  // 5. WhatsApp system template definitions (no mock messages)
  const templates = [
    {
      templateName: 'invoice_ready_v1',
      category: 'UTILITY',
      language: 'en_US',
      headerText: `${MSK_COMPANY_NAME} — Invoice Notification`,
      bodyText:
        `Dear {{1}},\n\nYour logistics invoice {{2}} for amount ₹{{3}} has been generated. Due date is {{4}}.\n\nYou can download the invoice directly using the secure link below.\n\nThank you for choosing ${MSK_COMPANY_NAME}.`,
      footerText: `${MSK_COMPANY_NAME} • Automated Notification`,
      parameters: '["party_name", "invoice_number", "grand_total", "due_date"]',
    },
    {
      templateName: 'payment_reminder_v1',
      category: 'UTILITY',
      language: 'en_US',
      headerText: `Payment Reminder — ${MSK_COMPANY_NAME}`,
      bodyText:
        `Dear {{1}},\n\nThis is a gentle reminder that invoice {{2}} has an outstanding balance of ₹{{3}} which was due on {{4}}.\n\nPlease arrange remittance at your earliest convenience:\nBank: ${MSK_BANK_DETAILS.bankName}\nA/C Name: ${MSK_BANK_DETAILS.accountName}\nA/C No: ${MSK_BANK_DETAILS.accountNo}\nIFSC: ${MSK_BANK_DETAILS.ifsc}\nBranch: ${MSK_BANK_DETAILS.branch}`,
      footerText: `${MSK_COMPANY_NAME} • Finance Department`,
      parameters: '["party_name", "invoice_number", "balance_amount", "due_date"]',
    },
    {
      templateName: 'container_gate_in_alert',
      category: 'OPERATIONS',
      language: 'en_US',
      headerText: 'Container Gate-In Update',
      bodyText:
        'Dear {{1}},\n\nContainer {{2}} (Size: {{3}}) has gated in at CFS Yard on {{4}}. Job Ref: {{5}}.\n\nCarting and stuffing operations are scheduled as per plan.',
      footerText: `${MSK_COMPANY_NAME} • CFS Operations`,
      parameters: '["party_name", "container_number", "size", "gate_in_date", "job_number"]',
    },
  ];

  for (const tpl of templates) {
    await prisma.whatsAppTemplate.upsert({
      where: { templateName: tpl.templateName },
      update: {},
      create: tpl,
    });
  }
  console.log(`  [OK] Ensured ${templates.length} WhatsApp template definition(s).`);

  console.log('Clean baseline seeding completed. Zero demo/transaction records created.');
}

main()
  .catch((e) => {
    console.error('Seeding failed:', e.message || e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
