import prisma from '../prisma.js';
import { PDFService } from '../services/pdfService.js';
import fs from 'fs';
import path from 'path';
async function main() {
    console.log('--- Verifying Canonical H&T Invoice PDF Generation ---');
    const settings = await prisma.companySettings.findUnique({ where: { id: 'default' } });
    // 1. Fetch latest HT_BILL invoice
    let invoice = await prisma.invoice.findFirst({
        where: {
            OR: [
                { billType: 'HT_BILL' },
                { invoiceNumber: { contains: '/HT/' } }
            ]
        },
        orderBy: { createdAt: 'desc' },
        include: {
            party: true,
            exporter: true,
            job: true,
            containers: true,
            items: true,
        },
    });
    if (!invoice) {
        console.log('No existing HT invoice found, constructing canonical test invoice...');
        invoice = {
            id: 'test-canonical-ht',
            invoiceNumber: 'MSK/HT/2026-27/0065',
            invoiceDate: new Date('2026-11-28'),
            dueDate: new Date('2026-12-12'),
            billType: 'HT_BILL',
            subType: 'HT_BILL',
            status: 'PAID',
            billToName: 'Insignia Logistics solution pvt.LTD',
            billToAddress: 'Plot No. 12, Sector 19, CBD Belapur, Navi Mumbai, Maharashtra 400614',
            billToGstin: '27TGHBKK123456XVZW',
            billToState: 'Maharashtra',
            billToStateCode: '27',
            isInterState: false,
            cgstRate: 9,
            sgstRate: 9,
            igstRate: 18,
            taxableAmount: 110700,
            cgstAmount: 9963,
            sgstAmount: 9963,
            igstAmount: 0,
            totalAmount: 130626,
            grandTotal: 130626,
            amountInWords: 'INR One Lakh Thirty Thousand Six Hundred Twenty-Six Only',
            verificationToken: 'v-test-canonical-0065',
            items: [
                { srNo: 1, description: 'Handling & Transportation (Loaded Containers)', hsnSacCode: '996719', quantity: 2, rate: 45000, amount: 90000, discount: 0, taxableValue: 90000 },
                { srNo: 2, description: 'Logistics & Service Charges', hsnSacCode: '996719', quantity: 1, rate: 5000, amount: 5000, discount: 0, taxableValue: 5000 },
                { srNo: 3, description: 'C-Lashing & Docking Charges', hsnSacCode: '996719', quantity: 2, rate: 3500, amount: 7000, discount: 0, taxableValue: 7000 },
                { srNo: 4, description: 'HAZ Sticker Charges', hsnSacCode: '996719', quantity: 2, rate: 850, amount: 1700, discount: 0, taxableValue: 1700 },
                { srNo: 5, description: 'Wooden Plywood Charges', hsnSacCode: '4415', quantity: 1, rate: 4200, amount: 4200, discount: 0, taxableValue: 4200 },
                { srNo: 6, description: 'Fumigation Charges', hsnSacCode: '996719', quantity: 1, rate: 2800, amount: 2800, discount: 0, taxableValue: 2800 },
            ],
            containers: [
                { containerNumber: 'MSCU4810294', size: "40' HC", type: 'Dry', emptyGateInDate: '2026-10-12', cartingDate: '2026-10-13', stuffingDate: '2026-10-15', lddOutDate: '2026-10-18', logisticsService: 'H&T Standard Haulage' },
                { containerNumber: 'MSCU9182740', size: "40' HC", type: 'Dry', emptyGateInDate: '2026-10-12', cartingDate: '2026-10-14', stuffingDate: '2026-10-16', lddOutDate: '2026-10-19', logisticsService: 'H&T Standard Haulage' },
            ],
            notes: '[CHA:MSK Custom House Agency] [JOB_NO:MSK/JOB/2026/0481] [EXPORTER_NAME:MSK Global Exports Ltd] [SHIPPING_BILLS:[{"sbNumber":"SB-982104","sbDate":"2026-11-28"}]]',
        };
    }
    console.log(`Using invoice: ${invoice.invoiceNumber} (${invoice.billType})`);
    const pdfBuffer = await PDFService.generateInvoicePDF(invoice, settings);
    console.log(`Generated PDF successfully: ${pdfBuffer.length} bytes`);
    const artifactDir = 'C:\\Users\\tanis\\.gemini\\antigravity\\brain\\c72c07c8-f5c9-4914-ba35-f186c78c346f';
    const outPath = path.join(artifactDir, 'Invoice_MSK_HT_Production_Canonical.pdf');
    fs.writeFileSync(outPath, pdfBuffer);
    console.log(`Saved canonical PDF to: ${outPath}`);
}
main().catch(console.error).finally(() => prisma.$disconnect());
