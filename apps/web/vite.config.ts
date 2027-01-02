import { defineConfig } from 'vite';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
// milsymbol'i pakett laeb vaikimisi kõik standardid (~1 MB). Kasutame ainult tuuma ja 2525C märke.
const milsymbolDir = dirname(require.resolve('milsymbol/package.json'));

// Arenduses suunab /ws ja /api päringud mänguserverisse (npm run dev käivitab mõlemad).
export default defineConfig({
  resolve: {
    alias: {
      'milsymbol-lite': join(milsymbolDir, 'index.mjs'),
      // APP-6D (numbrikoodiga) märgid laetakse eraldi tükina alles siis, kui neid vaja on
      'milsymbol-app6d': join(milsymbolDir, 'src/numbersidc.js'),
    },
  },
  server: {
    port: 5173,
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true }, '/api': { target: 'http://localhost:8787' } },
  },
  // haldus.html on eraldi leht (haldus.ts), mis kaarti ei lae
  build: { rollupOptions: { input: ['index.html', 'haldus.html'] }, target: 'es2022', chunkSizeWarningLimit: 1500 },
});
