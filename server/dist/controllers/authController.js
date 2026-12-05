import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma, { isDatabaseConnectionError, getDatabaseConnectionErrorMessage, } from '../prisma.js';
import { config } from '../config/index.js';
import { invalidateUserSession } from '../middleware/auth.js';
import { logAudit } from '../middleware/audit.js';
export class AuthController {
    static async login(req, res) {
        try {
            const { email, password } = req.body;
            if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
                return res.status(400).json({ error: 'Email and password are required' });
            }
            const cleanEmail = email.trim().toLowerCase();
            if (cleanEmail.length > 255 || password.length > 128) {
                return res.status(400).json({ error: 'Invalid input format or length.' });
            }
            if (!process.env.DATABASE_URL) {
                return res.status(503).json({
                    error: 'DATABASE_CONFIGURATION_REQUIRED',
                    message: 'Database connection required: Please configure DATABASE_URL in environment variables.',
                });
            }
            const user = await prisma.user.findUnique({
                where: { email: cleanEmail },
            });
            // Constant-time protection against timing-based user enumeration attacks
            let isMatch = false;
            if (user && user.active) {
                isMatch = await bcrypt.compare(password, user.passwordHash);
            }
            else {
                // Run dummy compare with uniform work factor
                await bcrypt.compare(password, '$2a$10$74tWvAEv5K7bFms1eF7Uv.Z2s53M515t814620023075276356789');
            }
            // Unified error response prevents account enumeration
            if (!user || !user.active || !isMatch) {
                return res.status(401).json({ error: 'Invalid email or password.' });
            }
            // 24-hour signed JWT session
            const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role }, config.jwtSecret, { expiresIn: '24h' });
            // Audit successful login
            await logAudit({
                action: 'UPDATE',
                entityType: 'SETTINGS',
                entityId: user.id,
                details: `User login successful: ${user.email} (${user.role})`,
                userId: user.id,
                userName: user.name,
            });
            return res.json({
                token,
                user: {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    role: user.role,
                },
            });
        }
        catch (err) {
            if (isDatabaseConnectionError(err)) {
                return res.status(503).json({
                    error: getDatabaseConnectionErrorMessage(),
                    code: 'DATABASE_UNAVAILABLE',
                });
            }
            return res.status(500).json({
                error: config.isProduction ? 'Internal authentication service error' : err.message,
            });
        }
    }
    static async logout(req, res) {
        try {
            let logoutUserId = req.user?.id;
            let logoutUserName = req.user?.name;
            let logoutEmail = req.user?.email;
            // If user object not attached via middleware, attempt graceful decode from Authorization header
            if (!logoutUserId) {
                const authHeader = req.headers.authorization;
                if (authHeader && authHeader.startsWith('Bearer ')) {
                    const rawToken = authHeader.split(' ')[1];
                    try {
                        const decoded = jwt.decode(rawToken);
                        if (decoded?.id) {
                            logoutUserId = decoded.id;
                            logoutUserName = decoded.name;
                            logoutEmail = decoded.email;
                        }
                    }
                    catch {
                        // Non-blocking decode failure
                    }
                }
            }
            // Audit the logout event if user identity is known
            if (logoutUserId) {
                await logAudit({
                    action: 'UPDATE',
                    entityType: 'SETTINGS',
                    entityId: logoutUserId,
                    details: `User logout: ${logoutEmail || logoutUserId} signed out`,
                    userId: logoutUserId,
                    userName: logoutUserName || 'User',
                    req,
                });
                invalidateUserSession(logoutUserId);
            }
            // Clear standard authentication cookies if set by browser/reverse proxy
            res.clearCookie('token', { path: '/' });
            res.clearCookie('logibill_token', { path: '/' });
            return res.json({
                success: true,
                message: 'Signed out successfully',
            });
        }
        catch (err) {
            return res.status(500).json({
                error: config.isProduction ? 'Internal server error' : err.message,
            });
        }
    }
    static async getMe(req, res) {
        try {
            if (!req.user) {
                return res.status(401).json({ error: 'Authentication required' });
            }
            const user = await prisma.user.findUnique({
                where: { id: req.user.id },
                select: { id: true, email: true, name: true, role: true, avatarUrl: true, active: true },
            });
            if (!user || !user.active) {
                return res.status(401).json({ error: 'User not found or account disabled' });
            }
            return res.json({ user });
        }
        catch (err) {
            if (isDatabaseConnectionError(err)) {
                return res.status(503).json({
                    error: getDatabaseConnectionErrorMessage(),
                    code: 'DATABASE_UNAVAILABLE',
                });
            }
            return res.status(500).json({
                error: config.isProduction ? 'Internal server error' : err.message,
            });
        }
    }
    static async listUsers(req, res) {
        try {
            const users = await prisma.user.findMany({
                select: { id: true, email: true, name: true, role: true, active: true, createdAt: true },
                orderBy: { name: 'asc' },
            });
            return res.json(users);
        }
        catch (err) {
            if (isDatabaseConnectionError(err)) {
                return res.status(503).json({
                    error: getDatabaseConnectionErrorMessage(),
                    code: 'DATABASE_UNAVAILABLE',
                });
            }
            return res.status(500).json({
                error: config.isProduction ? 'Internal server error' : err.message,
            });
        }
    }
    static async createUser(req, res) {
        try {
            const { name, email, password, role } = req.body;
            const cleanName = typeof name === 'string' ? name.trim() : '';
            const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
            const allowedRoles = ['ADMIN', 'ACCOUNT_MANAGER', 'DATA_ENTRY', 'BILLING', 'OPERATIONS', 'ACCOUNTANT', 'VIEWER'];
            if (!cleanName || !cleanEmail || typeof password !== 'string') {
                return res.status(400).json({ error: 'Name, email address, and password are required.' });
            }
            if (password.length < 8) {
                return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
            }
            const assignedRole = typeof role === 'string' && allowedRoles.includes(role.toUpperCase())
                ? role.toUpperCase()
                : 'DATA_ENTRY';
            const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });
            if (existing) {
                return res.status(409).json({ error: 'A user with this email already exists.' });
            }
            const passwordHash = await bcrypt.hash(password, 10);
            const created = await prisma.user.create({
                data: {
                    name: cleanName,
                    email: cleanEmail,
                    passwordHash,
                    role: assignedRole,
                    active: true,
                },
                select: { id: true, email: true, name: true, role: true, active: true, createdAt: true },
            });
            await logAudit({
                action: 'CREATE',
                entityType: 'SETTINGS',
                entityId: created.id,
                details: `Created user account ${created.email} (${created.role})`,
                req,
            });
            return res.status(201).json(created);
        }
        catch (err) {
            return res.status(500).json({
                error: config.isProduction ? 'Internal server error' : err.message,
            });
        }
    }
    static async updateUser(req, res) {
        try {
            const id = String(req.params.id || '');
            const { name, role, active, newPassword } = req.body;
            const allowedRoles = ['ADMIN', 'ACCOUNT_MANAGER', 'DATA_ENTRY', 'BILLING', 'OPERATIONS', 'ACCOUNTANT', 'VIEWER'];
            const existing = await prisma.user.findUnique({ where: { id } });
            if (!existing) {
                return res.status(404).json({ error: 'User not found.' });
            }
            if (req.user?.id === existing.id) {
                if (active === false) {
                    return res.status(400).json({ error: 'You cannot deactivate your own logged-in Administrator account.' });
                }
                if (role && String(role).toUpperCase() !== 'ADMIN') {
                    return res.status(400).json({ error: 'You cannot downgrade your own Administrator role.' });
                }
            }
            const data = {};
            if (typeof name === 'string' && name.trim()) {
                data.name = name.trim();
            }
            if (typeof role === 'string') {
                const upperRole = role.toUpperCase();
                if (!allowedRoles.includes(upperRole)) {
                    return res.status(400).json({ error: 'Invalid role selected.' });
                }
                data.role = upperRole;
            }
            if (typeof active === 'boolean') {
                data.active = active;
            }
            if (typeof newPassword === 'string' && newPassword.length > 0) {
                if (newPassword.length < 8) {
                    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
                }
                data.passwordHash = await bcrypt.hash(newPassword, 10);
            }
            const updated = await prisma.user.update({
                where: { id },
                data,
                select: { id: true, email: true, name: true, role: true, active: true, createdAt: true },
            });
            invalidateUserSession(id);
            await logAudit({
                action: 'UPDATE',
                entityType: 'SETTINGS',
                entityId: id,
                details: `Updated user account ${updated.email} (role=${updated.role}, active=${updated.active}${data.passwordHash ? ', password reset' : ''})`,
                req,
            });
            return res.json(updated);
        }
        catch (err) {
            return res.status(500).json({
                error: config.isProduction ? 'Internal server error' : err.message,
            });
        }
    }
    static async changePassword(req, res) {
        try {
            if (!req.user) {
                return res.status(401).json({ error: 'Authentication required' });
            }
            const { currentPassword, newPassword } = req.body;
            if (!currentPassword || !newPassword) {
                return res.status(400).json({ error: 'Current password and new password are required' });
            }
            if (typeof newPassword !== 'string' || newPassword.length < 8) {
                return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
            }
            const user = await prisma.user.findUnique({
                where: { id: req.user.id },
            });
            if (!user) {
                return res.status(404).json({ error: 'User not found' });
            }
            const isCurrentMatch = await bcrypt.compare(currentPassword, user.passwordHash);
            if (!isCurrentMatch) {
                return res.status(400).json({ error: 'Current password is incorrect' });
            }
            const salt = await bcrypt.genSalt(10);
            const newHash = await bcrypt.hash(newPassword, salt);
            await prisma.user.update({
                where: { id: user.id },
                data: { passwordHash: newHash },
            });
            await logAudit({
                action: 'UPDATE',
                entityType: 'SETTINGS',
                entityId: user.id,
                details: `Password changed for user ${user.email}`,
                req,
            });
            return res.json({ success: true, message: 'Password updated successfully' });
        }
        catch (err) {
            return res.status(500).json({
                error: config.isProduction ? 'Internal server error' : err.message,
            });
        }
    }
}
