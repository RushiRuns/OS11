import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import renderer from 'vite-plugin-electron-renderer';
import path from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: 'src/main/index.ts',
        vite: {
          resolve: {
            alias: {
              '@shared': path.resolve(__dirname, 'src/shared'),
              '@main': path.resolve(__dirname, 'src/main'),
              '@worker': path.resolve(__dirname, 'src/worker'),
            },
          },
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              // ws has optional native add-ons (bufferutil, utf-8-validate) that a bundler cannot resolve; it is loaded
              // from node_modules at run time like the other two. bonjour-service is loaded the same way, only when the
              // sync server starts to announce itself.
              external: ['better-sqlite3', 'keytar', 'ws', 'bonjour-service'],
            },
          },
        },
      },
      {
        onstart(options) {
          options.reload();
        },
        vite: {
          resolve: {
            alias: {
              '@shared': path.resolve(__dirname, 'src/shared'),
            },
          },
          build: {
            outDir: 'dist-electron',
            lib: {
              entry: 'src/main/window/preload.ts',
              formats: ['cjs'],
            },
            rollupOptions: {
              output: {
                entryFileNames: '[name].js',
              },
            },
          },
        },
      },
      {
        entry: 'src/worker/worker-main.ts',
        vite: {
          resolve: {
            alias: {
              '@shared': path.resolve(__dirname, 'src/shared'),
              '@main': path.resolve(__dirname, 'src/main'),
              '@worker': path.resolve(__dirname, 'src/worker'),
            },
          },
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['better-sqlite3'],
              output: {
                format: 'cjs',
                entryFileNames: '[name].js',
              },
            },
          },
        },
      },
    ]),
    renderer(),
  ],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@renderer': path.resolve(__dirname, 'src/renderer'),
      '@worker': path.resolve(__dirname, 'src/worker'),
      '@main': path.resolve(__dirname, 'src/main'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Recharts and data viz are bundled with dashboard chunk (PERFORMANCE.md §5)
          if (id.includes('node_modules/recharts')) {
            return 'dashboard';
          }
          // Chrono natural language date parser
          if (id.includes('node_modules/chrono-node')) {
            return 'chrono';
          }
          // Vendor chunk for all other external dependencies
          if (id.includes('node_modules')) {
            return 'vendor';
          }
        },
      },
    },
  },
});
