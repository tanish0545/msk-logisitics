import { PrismaClient } from '@prisma/client';
import { PDFService } from '../services/pdfService.js';
import fs from 'fs';
import path from 'path';
const prisma = new PrismaClient();
async function main() {
    const inv = await prisma.invoice.findFirst({
        where: { invoiceNumber: { contains: '0063' } },
        include: { items: true, containers: true, party: true },
    });
    if (!inv) {
        console.error('Invoice 0063 not found in DB!');
        return;
    }
    console.log(`Found invoice 0063 (ID: ${inv.id}, current items count: ${inv.items.length})`);
    // Define the exact 6 charges visible in the application screen
    const charges = [
        {
            srNo: 1,
            description: 'Handling & Transportation (Loaded Containers)',
            hsnSacCode: '996719',
            quantity: 2,
            unit: 'PER_CONTAINER',
            rate: 45000,
            amount: 90000,
            discount: 0,
            taxableValue: 90000,
            cgstRate: 9,
            cgstAmount: 8100,
            sgstRate: 9,
            sgstAmount: 8100,
            igstRate: 0,
            igstAmount: 0,
            totalAmount: 106200,
        },
        {
            srNo: 2,
            description: 'Air Bags Charges',
            hsnSacCode: '3926',
            quantity: 1,
            unit: 'LUMPSUM',
            rate: 1800,
            amount: 1800,
            discount: 0,
            taxableValue: 1800,
            cgstRate: 9,
            cgstAmount: 162,
            sgstRate: 9,
            sgstAmount: 162,
            igstRate: 0,
            igstAmount: 0,
            totalAmount: 2124,
        },
        {
            srNo: 3,
            description: 'Form 13 / Additional Charges',
            hsnSacCode: '996719',
            quantity: 1,
            unit: 'LUMPSUM',
            rate: 1500,
            amount: 1500,
            discount: 0,
            taxableValue: 1500,
            cgstRate: 9,
            cgstAmount: 135,
            sgstRate: 9,
            sgstAmount: 135,
            igstRate: 0,
            igstAmount: 0,
            totalAmount: 1770,
        },
        {
            srNo: 4,
            description: 'ODC Survey Report',
            hsnSacCode: '996719',
            quantity: 1,
            unit: 'LUMPSUM',
            rate: 6500,
            amount: 6500,
            discount: 0,
            taxableValue: 6500,
            cgstRate: 9,
            cgstAmount: 585,
            sgstRate: 9,
            sgstAmount: 585,
            igstRate: 0,
            igstAmount: 0,
            totalAmount: 7670,
        },
        {
            srNo: 5,
            description: 'Handling & Lifting Yard Charges',
            hsnSacCode: '996719',
            quantity: 1,
            unit: 'LUMPSUM',
            rate: 3200,
            amount: 3200,
            discount: 0,
            taxableValue: 3200,
            cgstRate: 9,
            cgstAmount: 288,
            sgstRate: 9,
            sgstAmount: 288,
            igstRate: 0,
            igstAmount: 0,
            totalAmount: 3776,
        },
        {
            srNo: 6,
            description: 'Equipment (Kelmar / Forklift / Crane)',
            hsnSacCode: '996719',
            quantity: 1,
            unit: 'LUMPSUM',
            rate: 7500,
            amount: 7500,
            discount: 0,
            taxableValue: 7500,
            cgstRate: 9,
            cgstAmount: 675,
            sgstRate: 9,
            sgstAmount: 675,
            igstRate: 0,
            igstAmount: 0,
            totalAmount: 8850,
        },
    ];
    const subtotal = charges.reduce((acc, c) => acc + c.amount, 0); // 110500
    const taxableAmount = subtotal; // 110500
    const cgstAmount = Math.round(taxableAmount * 0.09 * 100) / 100; // 9945
    const sgstAmount = Math.round(taxableAmount * 0.09 * 100) / 100; // 9945
    const totalGst = cgstAmount + sgstAmount; // 19890
    const grandTotal = taxableAmount + totalGst; // 130390
    const amountInWords = 'INR One Lakh Thirty Thousand Three Hundred Ninety Only';
    // Atomically update invoice header and replace line items
    await prisma.$transaction(async (tx) => {
        await tx.invoiceItem.deleteMany({ where: { invoiceId: inv.id } });
        await tx.invoiceItem.createMany({
            data: charges.map((ch) => ({
                invoiceId: inv.id,
                srNo: ch.srNo,
                description: ch.description,
                hsnSacCode: ch.hsnSacCode,
                quantity: ch.quantity,
                unit: ch.unit,
                rate: ch.rate,
                amount: ch.amount,
                discount: ch.discount,
                taxableValue: ch.taxableValue,
                cgstRate: ch.cgstRate,
                cgstAmount: ch.cgstAmount,
                sgstRate: ch.sgstRate,
                sgstAmount: ch.sgstAmount,
                igstRate: ch.igstRate,
                igstAmount: ch.igstAmount,
                totalAmount: ch.totalAmount,
            })),
        });
        await tx.invoice.update({
            where: { id: inv.id },
            data: {
                subtotal,
                discountAmount: 0,
                taxableAmount,
                cgstRate: 9,
                cgstAmount,
                sgstRate: 9,
                sgstAmount,
                igstRate: 0,
                igstAmount: 0,
                totalGst,
                roundOff: 0,
                grandTotal,
                balanceAmount: grandTotal,
                amountInWords,
            },
        });
    }, { timeout: 30000 });
    console.log(`Successfully updated invoice 0063 with 6 line items!`);
    console.log(`Subtotal: ₹${subtotal}, CGST: ₹${cgstAmount}, SGST: ₹${sgstAmount}, Grand Total: ₹${grandTotal}`);
    console.log(`Amount in Words: ${amountInWords}`);
    // Generate canonical PDF for invoice 0063
    const pdfBuffer = await PDFService.generateInvoicePDF(inv.id);
    const pdfDir = path.resolve(process.cwd(), 'storage/documents/2026/ht_bill');
    if (!fs.existsSync(pdfDir))
        fs.mkdirSync(pdfDir, { recursive: true });
    const pdfPath = path.join(pdfDir, 'Invoice_MSK_HT_2026-27_0063.pdf');
    fs.writeFileSync(pdfPath, pdfBuffer);
    console.log(`Generated canonical PDF at: ${pdfPath} (${pdfBuffer.length} bytes)`);
    // Also save in brain artifacts directory
    const artifactPdfPath = 'C:/Users/tanis/.gemini/antigravity/brain/c72c07c8-f5c9-4914-ba35-f186c78c346f/Invoice_MSK_HT_2026-27_0063_Canonical.pdf';
    fs.writeFileSync(artifactPdfPath, pdfBuffer);
    console.log(`Saved artifact PDF at: ${artifactPdfPath}`);
}
main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
