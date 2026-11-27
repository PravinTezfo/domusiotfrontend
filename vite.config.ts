
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, (process as any).cwd(), '');
  const apiUrl = env.VITE_API_URL || 'http://34.171.52.80:8080';
  const apiKey = env.VITE_BACKEND_API_KEY || '';

  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 3000,
      proxy: {
        '/api': {
          target: apiUrl,
          changeOrigin: true,
          secure: false,
          timeout: 60000, // 60 seconds
          proxyTimeout: 60000,
          onError: (err: any, _req: any, res: any) => {
            console.error('Proxy error:', err);
            if (!res.headersSent) {
              res.writeHead(502, { 'Content-Type': 'application/json' });
            }
            res.end(JSON.stringify({ error: 'Proxy error', message: err.message }));
          }
        }
      }
    },
    preview: {
      proxy: {
        '/api': {
          target: apiUrl,
          changeOrigin: true,
          secure: false,
          timeout: 60000,
          proxyTimeout: 60000,
          onError: (err: any, _req: any, res: any) => {
            console.error('Proxy error:', err);
            if (!res.headersSent) {
              res.writeHead(502, { 'Content-Type': 'application/json' });
            }
            res.end(JSON.stringify({ error: 'Proxy error', message: err.message }));
          }
        }
      }
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify(mode),
      'process.env.VITE_API_URL': JSON.stringify(apiUrl),
      'process.env.VITE_BACKEND_API_KEY': JSON.stringify(apiKey),
    }
  };
});
