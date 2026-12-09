import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const gscToken = (env.VITE_GOOGLE_SITE_VERIFICATION || env.GOOGLE_SITE_VERIFICATION || '').trim();
  const gaId = (env.VITE_GA_ID || env.GA_ID || '').trim();
  const validGsc = /^[a-zA-Z0-9_-]{10,120}$/.test(gscToken) ? gscToken : '';
  const validGa = /^(G|GT|AW|DC)-[A-Z0-9_-]{4,24}$/i.test(gaId) ? gaId : '';

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-analytics-and-verification',
        transformIndexHtml(html) {
          let nextHtml = html;
          if (validGsc && !/name=["']google-site-verification["']/i.test(nextHtml)) {
            nextHtml = nextHtml.replace(
              '</head>',
              `    <meta name="google-site-verification" content="${validGsc}" />\n  </head>`
            );
          }
          if (validGa && !nextHtml.includes('https://www.googletagmanager.com/gtag/js')) {
            nextHtml = nextHtml.replace(
              '</head>',
              `    <script async src="https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(validGa)}"></script>\n  </head>`
            );
          }
          return nextHtml;
        },
      },
      {
        name: 'inline-built-css',
        apply: 'build',
        transformIndexHtml: {
          order: 'post',
          handler(html, ctx) {
            const bundle = ctx.bundle;
            if (!bundle) return html;
            let nextHtml = html;
            for (const [fileName, chunk] of Object.entries(bundle)) {
              if (
                fileName.endsWith('.css') &&
                chunk.type === 'asset' &&
                typeof chunk.source === 'string'
              ) {
                const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const linkRe = new RegExp(
                  `<link[^>]+href=["']/?${escaped}["'][^>]*>`,
                  'i'
                );
                if (linkRe.test(nextHtml)) {
                  nextHtml = nextHtml.replace(
                    linkRe,
                    () => `<style>${chunk.source}</style>`
                  );
                }
              }
            }
            return nextHtml;
          },
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
