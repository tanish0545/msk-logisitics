import { PrismaClient } from '@prisma/client';
import { SequenceService } from '../services/sequenceService.js';
const prisma = new PrismaClient();
async function testConcurrency() {
    console.log('=== TESTING CONCURRENCY-SAFE INVOICE NUMBER ALLOCATION ===\n');
    const categories = ['HT_BILL', 'CREDIT_NOTE', 'EMPTY_CONTAINER', 'FORWARDING', 'TAX_INVOICE'];
    for (const cat of categories) {
        console.log(`Testing category: ${cat}`);
        // Simulate workers requesting sequence with bounded retry and jitter exactly like invoiceController
        const getNumberWithRetry = async (workerId) => {
            let attempts = 0;
            while (attempts < 5) {
                attempts++;
                try {
                    return await prisma.$transaction(async (tx) => {
                        return await SequenceService.getNextInvoiceNumber(tx, cat, new Date());
                    }, { timeout: 15000, maxWait: 15000 });
                }
                catch (e) {
                    if (attempts < 5) {
                        await new Promise((r) => setTimeout(r, 100 * attempts + Math.floor(Math.random() * 50)));
                        continue;
                    }
                    throw e;
                }
            }
            throw new Error(`Worker ${workerId} failed after 5 attempts`);
        };
        const promises = Array.from({ length: 4 }).map((_, i) => getNumberWithRetry(i));
        const results = await Promise.all(promises);
        console.log(`  Allocated numbers: ${results.join(', ')}`);
        const uniqueCount = new Set(results).size;
        if (uniqueCount !== results.length) {
            throw new Error(`CONCURRENCY VIOLATION DETECTED in ${cat}! Duplicate numbers allocated: ${results}`);
        }
        console.log(`  ✔ Confirmed 100% unique, collision-free allocations for ${cat}.\n`);
    }
    console.log('=== ALL CATEGORIES PASSED CONCURRENCY SAFETY TESTS ===');
}
testConcurrency()
    .catch((e) => {
    console.error('CONCURRENCY TEST FAILED:', e);
    process.exit(1);
})
    .finally(() => prisma.$disconnect());
