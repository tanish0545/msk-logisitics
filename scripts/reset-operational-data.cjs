/**
 * Secure One-Time Operational Data Reset Utility — MSK Logistics ERP
 *
 * - Connects ONLY through DATABASE_URL (loads server/.env when unset).
 * - Defaults to --dry-run (reads table counts only; never modifies data).
 * - Requires ALL of the following to execute:
 *     1. --execute flag
 *     2. RESET_OPERATIONAL_DATA=true environment variable
 *     3. Exact confirmation phrase:
 *        --confirm="RESET MSK OPERATIONAL DATA"
 *        (or RESET_CONFIRM_PHRASE="RESET MSK OPERATIONAL DATA")
 * - Creates and validates a timestamped backup OUTSIDE the repository before deleting anything.
 * - Verifies at least one active non-demo ADMIN account exists before modifying any record.
 * - Deletes dependent records in foreign-key-safe order inside a single database transaction.
 * - NEVER uses prisma migrate reset, db push --force-reset, or TRUNCATE CASCADE.
 * - NEVER runs automatically during startup, deployment, npm install, or normal seeding.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dotenv = require('dotenv');
const { PrismaClient } = require('@prisma/client');

const REPO_ROOT = path.resolve(__dirname, '..');
const REQUIRED_CONFIRM_PHRASE = 'RESET MSK OPERATIONAL DATA';
const STANDARD_TERMS_TEXT = [
  '1. Payment must be made within the agreed credit period of 30 days from the invoice date. In case of delay, interest at 18% per annum will be applicable as per Section 16 of the MSMED Act, 2006, subject to applicable MSME provisions.',
  '2. GST will be charged as applicable under prevailing GST laws.',
  '3. Any discrepancy in the invoice must be reported within 5 days of receipt.',
  '4. Please note that this document does not guarantee the delivery of the container or cargo. Delivery is contingent upon completion of customs and other statutory formalities.',
].join('\n\n');

const LEGACY_DEMO_EMAILS = [
  'admin@logibill.com',
  'billing@logibill.com',
  'ops@logibill.com',
  'accountant@logibill.com',
  'viewer@logibill.com',
];

const LEGACY_TERMS_PATTERN =
  /within 14 credit days|within 15 days of invoice date|freight forwarders association conditions|unless notified in writing within 7 days|attention within 7 days|all disputes.*mumbai jurisdiction/i;

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.join(REPO_ROOT, 'server', '.env') });
}
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('[RESET ABORTED] DATABASE_URL is not set.');
  process.exit(1);
}

const args = process.argv.slice(2);
const executeMode = args.includes('--execute') && !args.includes('--dry-run');
const removeNonAdmin = args.includes('--remove-non-admin');
const confirmArg = args.find((a) => a.startsWith('--confirm='));
const confirmPhrase = (confirmArg ? confirmArg.slice('--confirm='.length) : process.env.RESET_CONFIRM_PHRASE || '')
  .replace(/^['"]|['"]$/g, '')
  .trim();
const backupDirArg = args.find((a) => a.startsWith('--backup-dir='));
const backupDir = path.resolve(
  backupDirArg ? backupDirArg.slice('--backup-dir='.length) : path.join(os.homedir(), 'MSK-ERP-Backups')
);

function isInsideRepo(candidatePath) {
  const rel = path.relative(REPO_ROOT, candidatePath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

if (isInsideRepo(backupDir)) {
  console.error(`[RESET ABORTED] Backup directory must be OUTSIDE the repository (${REPO_ROOT}). Got: ${backupDir}`);
  process.exit(1);
}

function describeDatabaseTarget(rawUrl) {
  const u = new URL(rawUrl);
  return {
    host: u.hostname,
    port: u.port || '5432',
    database: u.pathname.replace(/^\//, ''),
    schema: u.searchParams.get('schema') || 'public',
  };
}

function timestampSlug() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function tryPgDump(targetInfo, outFile) {
  try {
    const urlObj = new URL(dbUrl);
    // pg_dump does not recognize Prisma-only query parameters like schema / pgbouncer / connection_limit
    urlObj.searchParams.delete('schema');
    urlObj.searchParams.delete('pgbouncer');
    urlObj.searchParams.delete('connection_limit');
    urlObj.searchParams.delete('pool_timeout');
    const dumpArgs = ['--no-owner', '--no-privileges', `--schema=${targetInfo.schema}`, '-f', outFile, urlObj.toString()];
    execFileSync('pg_dump', dumpArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    if (fs.existsSync(outFile) && fs.statSync(outFile).size > 0) {
      return { ok: true, method: 'pg_dump', file: outFile, bytes: fs.statSync(outFile).size };
    }
  } catch (err) {
    return { ok: false, reason: err.code === 'ENOENT' ? 'pg_dump not found on PATH' : (err.message || String(err)) };
  }
  return { ok: false, reason: 'pg_dump produced an empty file' };
}

async function createJsonBackup(prisma, targetInfo, outFile) {
  const data = {
    meta: {
      createdAt: new Date().toISOString(),
      target: targetInfo,
      format: 'msk-erp-full-logical-json-backup-v1',
    },
    tables: {
      User: await prisma.user.findMany(),
      CompanySettings: await prisma.companySettings.findMany(),
      Party: await prisma.party.findMany(),
      PartyAddress: await prisma.partyAddress.findMany(),
      PartyContact: await prisma.partyContact.findMany(),
      Exporter: await prisma.exporter.findMany(),
      Job: await prisma.job.findMany(),
      Container: await prisma.container.findMany(),
      ChargeMaster: await prisma.chargeMaster.findMany(),
      Invoice: await prisma.invoice.findMany(),
      BillTypeOption: await prisma.billTypeOption.findMany(),
      InvoiceContainer: await prisma.invoiceContainer.findMany(),
      InvoiceShippingBill: await prisma.invoiceShippingBill.findMany(),
      InvoiceItem: await prisma.invoiceItem.findMany(),
      InvoiceWaraiVehicle: await prisma.invoiceWaraiVehicle.findMany(),
      Payment: await prisma.payment.findMany(),
      WhatsAppMessage: await prisma.whatsAppMessage.findMany(),
      WhatsAppTemplate: await prisma.whatsAppTemplate.findMany(),
      AuditLog: await prisma.auditLog.findMany(),
      InvoiceSequence: await prisma.invoiceSequence.findMany(),
      JobSequence: await prisma.jobSequence.findMany(),
      Document: await prisma.document.findMany(),
      DataEntryRecord: await prisma.dataEntryRecord.findMany(),
      CartingRecord: await prisma.cartingRecord.findMany(),
    },
  };
  fs.writeFileSync(outFile, JSON.stringify(data, null, 2), 'utf8');
  const bytes = fs.statSync(outFile).size;
  if (bytes <= 0) {
    throw new Error(`Backup file is empty: ${outFile}`);
  }
  // Re-read & validate JSON parses cleanly
  const verify = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  const verifiedCounts = Object.fromEntries(
    Object.entries(verify.tables).map(([k, arr]) => [k, Array.isArray(arr) ? arr.length : -1])
  );
  return { ok: true, method: 'logical-json-snapshot', file: outFile, bytes, verifiedCounts };
}

async function getCounts(prisma) {
  const [
    User,
    CompanySettings,
    Party,
    PartyAddress,
    PartyContact,
    Exporter,
    Job,
    Container,
    ChargeMaster,
    Invoice,
    BillTypeOption,
    InvoiceContainer,
    InvoiceShippingBill,
    InvoiceItem,
    InvoiceWaraiVehicle,
    Payment,
    WhatsAppMessage,
    WhatsAppTemplate,
    AuditLog,
    InvoiceSequence,
    JobSequence,
    DocumentAll,
    DocumentOperational,
    DataEntryRecord,
    CartingRecord,
    ChargeMasterNonZero,
    InvoiceSeqNonZero,
    JobSeqNonZero,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.companySettings.count(),
    prisma.party.count(),
    prisma.partyAddress.count(),
    prisma.partyContact.count(),
    prisma.exporter.count(),
    prisma.job.count(),
    prisma.container.count(),
    prisma.chargeMaster.count(),
    prisma.invoice.count(),
    prisma.billTypeOption.count(),
    prisma.invoiceContainer.count(),
    prisma.invoiceShippingBill.count(),
    prisma.invoiceItem.count(),
    prisma.invoiceWaraiVehicle.count(),
    prisma.payment.count(),
    prisma.whatsAppMessage.count(),
    prisma.whatsAppTemplate.count(),
    prisma.auditLog.count(),
    prisma.invoiceSequence.count(),
    prisma.jobSequence.count(),
    prisma.document.count(),
    prisma.document.count({ where: { entityType: { notIn: ['SETTINGS'] } } }),
    prisma.dataEntryRecord.count(),
    prisma.cartingRecord.count(),
    prisma.chargeMaster.count({ where: { defaultRate: { not: 0 } } }),
    prisma.invoiceSequence.count({ where: { currentSeq: { not: 0 } } }),
    prisma.jobSequence.count({ where: { currentSeq: { not: 0 } } }),
  ]);

  return {
    toDelete: {
      WhatsAppMessage,
      AuditLog,
      Document_Operational: DocumentOperational,
      Payment,
      InvoiceWaraiVehicle,
      InvoiceShippingBill,
      InvoiceItem,
      InvoiceContainer,
      Invoice,
      Container,
      Job,
      CartingRecord,
      DataEntryRecord,
      PartyContact,
      PartyAddress,
      Party,
      Exporter,
    },
    toReset: {
      InvoiceSequence_Total: InvoiceSequence,
      InvoiceSequence_NonZero: InvoiceSeqNonZero,
      JobSequence_Total: JobSequence,
      JobSequence_NonZero: JobSeqNonZero,
      ChargeMaster_NonZeroDefaultRate: ChargeMasterNonZero,
    },
    toPreserve: {
      User,
      CompanySettings,
      ChargeMaster,
      BillTypeOption,
      WhatsAppTemplate,
      Document_SettingsPreserved: DocumentAll - DocumentOperational,
    },
  };
}

async function main() {
  const target = describeDatabaseTarget(dbUrl);
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

  try {
    console.log('\n=== MSK LOGISTICS ERP — OPERATIONAL DATA RESET ===');
    console.log(`Mode: ${executeMode ? 'EXECUTE (DESTRUCTIVE)' : 'DRY-RUN (READ-ONLY)'}`);
    console.log(`Target DB: host=${target.host}, port=${target.port}, database=${target.database}, schema=${target.schema}`);
    console.log(`Backup Directory (outside repo): ${backupDir}`);

    const activeAdmins = await prisma.user.findMany({
      where: { role: 'ADMIN', active: true, email: { notIn: LEGACY_DEMO_EMAILS } },
      select: { id: true, email: true, name: true },
    });
    const allUsers = await prisma.user.findMany({
      select: { id: true, email: true, role: true, active: true },
      orderBy: { createdAt: 'asc' },
    });
    const demoUsers = allUsers.filter((u) => LEGACY_DEMO_EMAILS.includes(u.email));
    const nonAdminNonDemo = allUsers.filter(
      (u) => !LEGACY_DEMO_EMAILS.includes(u.email) && !(u.role === 'ADMIN' && u.active)
    );

    console.log('\nVerified active ADMIN accounts:', activeAdmins.map((u) => u.email));
    console.log('Legacy demo accounts found:', demoUsers.map((u) => u.email));
    console.log('Other non-admin accounts:', nonAdminNonDemo.map((u) => `${u.email} (${u.role})`));

    if (activeAdmins.length === 0) {
      throw new Error(
        'SAFETY ABORT: Zero verified active ADMIN accounts exist in this database. ' +
          'Refusing to proceed to prevent client lockout.'
      );
    }

    const before = await getCounts(prisma);
    console.log('\nBEFORE COUNTS:');
    console.log(JSON.stringify(before, null, 2));

    if (!executeMode) {
      console.log('\n[DRY-RUN COMPLETE] No records were modified and no backup was skipped.');
      console.log('To execute against this EXACT target database, run with ALL guards:');
      console.log('  RESET_OPERATIONAL_DATA=true node scripts/reset-operational-data.cjs --execute --confirm="RESET MSK OPERATIONAL DATA"');
      if (nonAdminNonDemo.length > 0) {
        console.log('  (Optional: pass --remove-non-admin to also remove non-ADMIN accounts after backup.)');
      }
      return;
    }

    // Strict execution safety gates
    if (process.env.RESET_OPERATIONAL_DATA !== 'true') {
      throw new Error('SAFETY ABORT: RESET_OPERATIONAL_DATA=true environment variable is required for --execute.');
    }
    if (confirmPhrase !== REQUIRED_CONFIRM_PHRASE) {
      throw new Error(
        `SAFETY ABORT: Exact confirmation phrase required (--confirm="${REQUIRED_CONFIRM_PHRASE}").`
      );
    }

    // Create & validate timestamped backup OUTSIDE the repository BEFORE deleting anything
    fs.mkdirSync(backupDir, { recursive: true });
    const slug = timestampSlug();
    const sqlDumpPath = path.join(backupDir, `msk_erp_${target.database}_${target.schema}_${slug}.dump`);
    const jsonBackupPath = path.join(backupDir, `msk_erp_${target.database}_${target.schema}_${slug}.json`);

    let backupInfo = null;
    const pgDumpRes = tryPgDump(target, sqlDumpPath);
    if (pgDumpRes.ok) {
      backupInfo = pgDumpRes;
      console.log(`\n[BACKUP VERIFIED] pg_dump created: ${pgDumpRes.file} (${pgDumpRes.bytes} bytes)`);
    } else {
      console.log(`\n[BACKUP INFO] ${pgDumpRes.reason}; creating verified full logical JSON backup...`);
      backupInfo = await createJsonBackup(prisma, target, jsonBackupPath);
      console.log(`[BACKUP VERIFIED] Full JSON snapshot created: ${backupInfo.file} (${backupInfo.bytes} bytes)`);
    }

    if (!backupInfo || !fs.existsSync(backupInfo.file) || fs.statSync(backupInfo.file).size <= 0) {
      throw new Error('SAFETY ABORT: Backup verification failed (file missing or empty). Nothing was deleted.');
    }

    // Delete operational records in FK-safe order inside ONE transaction
    const existingSettings = await prisma.companySettings.findUnique({
      where: { id: 'default' },
      select: { termsAndConditions: true },
    });

    await prisma.$transaction(
      async (tx) => {
        // 1. Leaf / dependent operational records
        await tx.whatsAppMessage.deleteMany();
        await tx.auditLog.deleteMany();
        await tx.document.deleteMany({ where: { entityType: { notIn: ['SETTINGS'] } } });
        await tx.payment.deleteMany();
        await tx.invoiceWaraiVehicle.deleteMany();
        await tx.invoiceShippingBill.deleteMany();
        await tx.invoiceItem.deleteMany();
        await tx.invoiceContainer.deleteMany();

        // 2. Parent transactional records
        await tx.invoice.deleteMany();
        await tx.container.deleteMany();
        await tx.job.deleteMany();
        await tx.cartingRecord.deleteMany();
        await tx.dataEntryRecord.deleteMany();

        // 3. Party/Exporter master & child records
        await tx.partyContact.deleteMany();
        await tx.partyAddress.deleteMany();
        await tx.party.deleteMany();
        await tx.exporter.deleteMany();

        // 4. Remove legacy demo users (and non-admin users only if explicitly requested)
        const emailsToRemove = [...LEGACY_DEMO_EMAILS];
        if (removeNonAdmin) {
          for (const u of nonAdminNonDemo) emailsToRemove.push(u.email);
        }
        if (emailsToRemove.length > 0) {
          await tx.user.deleteMany({
            where: {
              email: { in: emailsToRemove },
              id: { notIn: activeAdmins.map((a) => a.id) },
            },
          });
        }

        // 5. Reset counters & ChargeMaster defaultRate values to 0 (preserving descriptions, HSN/SAC, units, GST)
        await tx.invoiceSequence.updateMany({ data: { currentSeq: 0 } });
        await tx.jobSequence.updateMany({ data: { currentSeq: 0 } });
        await tx.chargeMaster.updateMany({ data: { defaultRate: 0 } });

        // 6. Reset CompanySettings nextInvoiceSeq to 1 (& normalize legacy 3-clause terms to standard 4 clauses)
        const settingsUpdate = { nextInvoiceSeq: 1 };
        if (existingSettings && (!existingSettings.termsAndConditions || LEGACY_TERMS_PATTERN.test(existingSettings.termsAndConditions))) {
          settingsUpdate.termsAndConditions = STANDARD_TERMS_TEXT;
        }
        await tx.companySettings.updateMany({
          where: { id: 'default' },
          data: settingsUpdate,
        });
      },
      { maxWait: 15000, timeout: 120000 }
    );

    const after = await getCounts(prisma);
    console.log('\nAFTER COUNTS:');
    console.log(JSON.stringify(after, null, 2));

    console.log('\n=== RESET SUMMARY ===');
    console.log(`Backup Location: ${backupInfo.file} (${backupInfo.bytes} bytes, method=${backupInfo.method})`);
    console.log('Removed Records:', Object.entries(before.toDelete).map(([k, v]) => `${k}=${v}`).join(', '));
    console.log('Preserved Records:', JSON.stringify(after.toPreserve));
    console.log('Counters Reset: InvoiceSequence->0, JobSequence->0, CompanySettings.nextInvoiceSeq->1, ChargeMaster.defaultRate->0');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('\n[RESET FAILED]', err.message || err);
  process.exit(1);
});
