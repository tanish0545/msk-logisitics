import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import app from './app.js';
import { config } from './config/index.js';
import prisma, { ensureDatabaseConnectedOnStartup, disconnectDatabase, } from './prisma.js';
import { ensureDefaultAccounts } from './services/accountProvisionService.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Serve Client Static Build in Production (Local Node Server)
const clientDistPath = path.resolve(__dirname, '../../client/dist');
app.use(express.static(clientDistPath));
app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
        return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'), (err) => {
        if (err) {
            // In development when client runs via Vite on port 3000
            res.status(200).send('LogiBill ERP Backend API is running on port ' + config.port + '. Frontend runs on port 3000.');
        }
    });
});
// Always export default app for serverless / Vercel deployment
export default app;
const globalServerState = globalThis;
let isShuttingDown = false;
async function gracefulShutdown(signal) {
    if (isShuttingDown)
        return;
    isShuttingDown = true;
    console.log(`[Server] Received ${signal}. Closing HTTP server before disconnecting PostgreSQL...`);
    const activeServer = globalServerState.__mskHttpServer;
    try {
        if (activeServer && activeServer.listening) {
            await new Promise((resolve) => {
                const timeout = setTimeout(() => {
                    activeServer.closeAllConnections?.();
                    resolve();
                }, 1200);
                activeServer.close(() => {
                    clearTimeout(timeout);
                    resolve();
                });
                activeServer.closeIdleConnections?.();
            });
            console.log('[Server] HTTP server stopped accepting new requests.');
        }
    }
    catch (err) {
        console.warn('[Server] Error closing HTTP server:', err?.message || err);
    }
    finally {
        globalServerState.__mskHttpServer = null;
        await disconnectDatabase();
        console.log('[Server] Prisma disconnected cleanly.');
        process.exit(0);
    }
}
async function bootstrap() {
    if (globalServerState.__mskBootstrapped && globalServerState.__mskHttpServer?.listening) {
        return;
    }
    globalServerState.__mskBootstrapped = true;
    console.log(`[Database] Initializing PostgreSQL connection (${config.database.sanitizedUrl})`);
    // Verify PostgreSQL connectivity before dependent operations run
    const dbReady = await ensureDatabaseConnectedOnStartup(2);
    if (dbReady) {
        console.log('[Database] PostgreSQL connectivity verified.');
        if (process.env.NODE_ENV === 'development' && process.env.ENABLE_AUTO_PROVISION === 'true') {
            try {
                await ensureDefaultAccounts();
            }
            catch (err) {
                console.warn('Initial account provisioning skipped:', err.message);
            }
        }
    }
    else {
        console.error('[Database] Initial PostgreSQL connectivity check failed. Starting API in degraded recovery mode.');
    }
    // Ensure any stale HTTP server reference from a previous hot evaluation is closed first
    if (globalServerState.__mskHttpServer?.listening) {
        await new Promise((resolve) => globalServerState.__mskHttpServer.close(() => resolve()));
    }
    // Verify port is genuinely free before binding (prevents unhandled dual-stack EADDRINUSE crashes)
    const portFree = await new Promise((resolve) => {
        const probe = http.createServer();
        probe.once('error', () => resolve(false));
        probe.once('listening', () => {
            probe.close(() => resolve(true));
        });
        probe.listen(config.port);
    });
    if (!portFree) {
        console.error(`[Server Error] Port ${config.port} is already in use (EADDRINUSE). Another backend or desktop instance may already be running on port ${config.port}.`);
        await disconnectDatabase();
        process.exit(1);
        return;
    }
    const httpServer = app.listen(config.port, () => {
        console.log(`🚀 MSK Logistics ERP Server running on http://localhost:${config.port}`);
        console.log(`📡 GST Integration: ${config.gst.isMock ? 'MOCK SANDBOX' : 'LIVE GSP'}`);
        console.log(`💬 WhatsApp Integration: ${config.whatsapp.isMock ? 'MOCK SANDBOX' : 'LIVE CLOUD API'}`);
    });
    httpServer.on('error', async (err) => {
        if (err.code === 'EADDRINUSE') {
            console.error(`[Server Error] Port ${config.port} became unavailable (EADDRINUSE). Stopping duplicate server startup.`);
        }
        else {
            console.error('[Server Error] HTTP server error:', err);
        }
        await disconnectDatabase();
        process.exit(1);
    });
    globalServerState.__mskHttpServer = httpServer;
    // Bind shutdown handlers once per process
    process.removeAllListeners('SIGINT');
    process.removeAllListeners('SIGTERM');
    process.once('SIGINT', () => void gracefulShutdown('SIGINT'));
    process.once('SIGTERM', () => void gracefulShutdown('SIGTERM'));
    process.on('message', (msg) => {
        if (msg === 'SHUTDOWN' || (msg && msg.type === 'SHUTDOWN')) {
            void gracefulShutdown('IPC_SHUTDOWN');
        }
    });
}
if (!process.env.VERCEL) {
    void prisma; // Ensure singleton initialization side effects run deterministically
    bootstrap().catch(async (err) => {
        console.error('[Server] Fatal bootstrap failure:', err);
        await disconnectDatabase();
        process.exit(1);
    });
}
