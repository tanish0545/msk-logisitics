import prisma from './prisma.js';
async function main() {
    const allInvoices = await prisma.invoice.findMany({
        select: { id: true, invoiceNumber: true, billType: true, createdAt: true },
        orderBy: { invoiceNumber: 'asc' }
    });
    console.log('All Invoices in DB (' + allInvoices.length + '):');
    for (const inv of allInvoices) {
        console.log(` - ${inv.invoiceNumber} (${inv.billType}) [${inv.id}] created at ${inv.createdAt}`);
    }
    const allSequences = await prisma.invoiceSequence.findMany();
    console.log('All Invoice Sequences:');
    for (const s of allSequences) {
        console.log(` - id: ${s.id}, prefix: ${s.prefix}, FY: ${s.financialYear}, currentSeq: ${s.currentSeq}`);
    }
}
main().catch(console.error).finally(() => prisma.$disconnect());
