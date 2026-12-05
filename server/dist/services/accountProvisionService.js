import bcrypt from 'bcryptjs';
import prisma from '../prisma.js';
export async function ensureDefaultAccounts() {
    try {
        const salt = await bcrypt.genSalt(10);
        // 1. Admin account: admin@login / admin@123
        let adminUser = await prisma.user.findUnique({
            where: { email: 'admin@login' },
        });
        if (!adminUser) {
            const passwordHash = await bcrypt.hash('admin@123', salt);
            adminUser = await prisma.user.create({
                data: {
                    email: 'admin@login',
                    passwordHash,
                    name: 'MSK System Administrator',
                    role: 'ADMIN',
                    active: true,
                },
            });
            console.log('🔒 Provisioned initial Admin account: admin@login');
        }
        // 2. Account Manager account: account@login / Account@123
        const existingAccount = await prisma.user.findUnique({
            where: { email: 'account@login' },
        });
        if (!existingAccount) {
            const passwordHash = await bcrypt.hash('Account@123', salt);
            await prisma.user.create({
                data: {
                    email: 'account@login',
                    passwordHash,
                    name: 'MSK Account Manager',
                    role: 'ACCOUNT_MANAGER',
                    active: true,
                },
            });
            console.log('🔒 Provisioned initial Account Manager account: account@login');
        }
        // 3. Data Entry Operator account: operator@login / Operator@123
        const existingOperator = await prisma.user.findUnique({
            where: { email: 'operator@login' },
        });
        if (!existingOperator) {
            const passwordHash = await bcrypt.hash('Operator@123', salt);
            await prisma.user.create({
                data: {
                    email: 'operator@login',
                    passwordHash,
                    name: 'MSK Data Entry Operator',
                    role: 'DATA_ENTRY',
                    active: true,
                },
            });
            console.log('🔒 Provisioned initial Data Entry Operator account: operator@login');
        }
        else if (existingOperator.role !== 'DATA_ENTRY') {
            await prisma.user.update({
                where: { email: 'operator@login' },
                data: { role: 'DATA_ENTRY', active: true },
            });
        }
        // 4. Clean up legacy fake demo accounts (admin@logibill.com, etc.)
        const legacyDemoEmails = [
            'admin@logibill.com',
            'billing@logibill.com',
            'ops@logibill.com',
            'accountant@logibill.com',
            'viewer@logibill.com',
        ];
        const demoUsers = await prisma.user.findMany({
            where: { email: { in: legacyDemoEmails } },
            select: { id: true, email: true },
        });
        if (demoUsers.length > 0 && adminUser) {
            const demoUserIds = demoUsers.map((u) => u.id);
            // Reassign any audit logs pointing to demo user IDs to avoid FK violations
            await prisma.auditLog.updateMany({
                where: { userId: { in: demoUserIds } },
                data: { userId: adminUser.id },
            });
            // Remove the demo user records
            const deleted = await prisma.user.deleteMany({
                where: { id: { in: demoUserIds } },
            });
            console.log(`🧹 Cleaned up ${deleted.count} legacy demo accounts.`);
        }
    }
    catch (err) {
        console.warn('Account provisioning skipped or already executed:', err.message);
    }
}
