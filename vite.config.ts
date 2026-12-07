import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'JSON Kit',
        short_name: 'JSON Kit',
        description:
          'Your essential JSON toolkit. A modern, local-first workspace for editing, validating, exploring, comparing, transforming, and working with JSON.',
        categories: ['developer tools', 'utilities'],
        theme_color: '#F5F5F7',
        background_color: '#F5F5F7',
        display: 'standalone',
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Cache only static application shell assets; never cache user document content
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          monaco: ['monaco-editor', '@monaco-editor/react'],
          faker: ['@faker-js/faker'],
          validators: ['ajv', 'ajv-formats', 'jsondiffpatch', 'jsonpath-plus'],
          converters: ['js-yaml', 'papaparse', 'fast-xml-parser', 'jszip'],
        },
      },
    },
  },
});
