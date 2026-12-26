import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const proxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:4000';

/** Route browser API traffic through Vite and strip the browser Origin header
 *  so the remote API's strict CORS allow-list does not reject localhost previews. */
const proxy: ProxyOptions = {
  target: proxyTarget,
  changeOrigin: true,
  configure(proxyServer) {
    proxyServer.on('proxyReq', (proxyReq) => {
      proxyReq.removeHeader('origin');
      proxyReq.removeHeader('referer');
    });
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': proxy,
      '/s/': proxy,
      '/health': proxy,
    },
  },
});
