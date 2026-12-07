import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const isProd = mode === 'production';
  const apiTarget =
    process.env.VITE_API_TARGET ||
    `http://127.0.0.1:${process.env.BACKEND_PORT || process.env.PORT || '5000'}`;

  const configureProxy = (proxy: any) => {
    proxy.on('error', (err: any, _req: any, res: any) => {
      console.error(`[Vite Proxy Error] Backend unreachable at ${apiTarget}: ${err?.code || err?.message}`);
      if (res && !res.headersSent && typeof res.writeHead === 'function') {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: `Backend API server unreachable at ${apiTarget} (${err?.code || 'ECONNREFUSED'}). Ensure the MSK ERP backend server is running.`,
          })
        );
      }
    });
  };

  return {
    plugins: [react()],
    build: {
      sourcemap: false, // Strict: Prevent leaking TypeScript source code maps to browser
      minify: 'esbuild',
      cssMinify: true,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('node_modules/qrcode') || id.includes('node_modules/clsx') || id.includes('node_modules/tailwind-merge')) {
              return 'vendor-utils';
            }
          },
        },
      },
      chunkSizeWarningLimit: 600,
    },
    esbuild: {
      drop: isProd ? (['console', 'debugger'] as ('console' | 'debugger')[]) : [],
    },
    server: {
      host: true,
      port: 3000,
      strictPort: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          secure: false,
          configure: configureProxy,
        },
        '/bills': {
          target: apiTarget,
          changeOrigin: true,
          secure: false,
          configure: configureProxy,
        },
      },
    },
  };
});
