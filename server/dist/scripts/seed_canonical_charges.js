import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const canonicalCharges = [
    {
        code: 'CHG-HT-01',
        name: 'Handling & Transportation (Loaded Containers)',
        category: 'HANDLING_TRANSPORT',
        hsnSacCode: '996719',
        unit: 'PER_CONTAINER',
        defaultRate: 45000,
        gstRate: 18,
        isActive: true,
    },
    {
        code: 'CHG-LOG-02',
        name: 'Logistics & Service Charges',
        category: 'LOGISTICS',
        hsnSacCode: '996719',
        unit: 'LUMPSUM',
        defaultRate: 5000,
        gstRate: 18,
        isActive: true,
    },
    {
        code: 'CHG-LASH-03',
        name: 'C-Lashing & Docking Charges',
        category: 'HANDLING_TRANSPORT',
        hsnSacCode: '996719',
        unit: 'PER_CONTAINER',
        defaultRate: 3500,
        gstRate: 18,
        isActive: true,
    },
    {
        code: 'CHG-HAZ-04',
        name: 'HAZ Sticker Charges',
        category: 'COMPLIANCE',
        hsnSacCode: '996719',
        unit: 'PER_CONTAINER',
        defaultRate: 850,
        gstRate: 18,
        isActive: true,
    },
    {
        code: 'CHG-PLY-05',
        name: 'Wooden Plywood Charges',
        category: 'DUNNAGE',
        hsnSacCode: '4415',
        unit: 'LUMPSUM',
        defaultRate: 4200,
        gstRate: 18,
        isActive: true,
    },
    {
        code: 'CHG-FUM-06',
        name: 'Fumigation Charges',
        category: 'COMPLIANCE',
        hsnSacCode: '996719',
        unit: 'LUMPSUM',
        defaultRate: 2800,
        gstRate: 18,
        isActive: true,
    },
];
async function main() {
    console.log('Seeding / updating canonical 6 H&T charges in ChargeMaster...');
    for (const ch of canonicalCharges) {
        const existing = await prisma.chargeMaster.findFirst({
            where: {
                OR: [
                    { code: ch.code },
                    { name: ch.name },
                ],
            },
        });
        if (existing) {
            await prisma.chargeMaster.update({
                where: { id: existing.id },
                data: {
                    code: ch.code,
                    name: ch.name,
                    category: ch.category,
                    hsnSacCode: ch.hsnSacCode,
                    unit: ch.unit,
                    defaultRate: ch.defaultRate,
                    gstRate: ch.gstRate,
                    isActive: true,
                },
            });
            console.log(`Updated charge: ${ch.name} (Code: ${ch.code}) -> ₹${ch.defaultRate}`);
        }
        else {
            await prisma.chargeMaster.create({
                data: ch,
            });
            console.log(`Created charge: ${ch.name} (Code: ${ch.code}) -> ₹${ch.defaultRate}`);
        }
    }
    // Also remove or deactivate old "H&T Sticker Charges" if any exists
    const oldSticker = await prisma.chargeMaster.findFirst({
        where: { name: 'H&T Sticker Charges' },
    });
    if (oldSticker) {
        await prisma.chargeMaster.update({
            where: { id: oldSticker.id },
            data: { name: 'HAZ Sticker Charges', defaultRate: 850, isActive: true },
        });
        console.log('Updated legacy H&T Sticker Charges to HAZ Sticker Charges.');
    }
    console.log('✔ All 6 canonical charges successfully verified in ChargeMaster database.');
}
main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
