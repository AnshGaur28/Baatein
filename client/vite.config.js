import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const server = process.env.API_URL ?? 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // index.html is the app, widget.html the chat inside the bubble on other websites.
  build: { rolldownOptions: { input: ['index.html', 'widget.html'] } },
  server: {
    host: true,
    port: 5174,
    // The same paths go to the load balancer through CloudFront in production.
    proxy: {
      '/api': server,
      '/socket.io': { target: server, ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './test/setup.js',
    restoreMocks: true,
  },
});
