import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

const built = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const buildId = `${pkg.version}-${Date.now().toString(36)}`;

// Open tabs poll /version.json and ask to update when the deployed build differs from theirs.
const versionFile = (): Plugin => ({
  name: 'version-file', apply: 'build',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: pkg.version, build: buildId }) }); },
});

export default defineConfig({
  plugins: [react(), versionFile()],
  // Shown on the Account page and in problem reports.
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version),
    'import.meta.env.VITE_APP_BUILT': JSON.stringify(built),
    'import.meta.env.VITE_APP_BUILD_ID': JSON.stringify(buildId),
  },
  build: {
    outDir: 'dist', sourcemap: false,
    // The Firebase SDK alone is ~660 kB; it is its own long-cached chunk.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // Libraries change rarely: separate chunks stay cached across app updates.
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/, priority: 2 },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
});
