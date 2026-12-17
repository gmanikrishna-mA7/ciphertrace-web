import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { localAcceptance } from './scripts/local-acceptance';

/**
 * H1 §04 / Test F22: Refuse live/production builds
 * if synthetic mocks are enabled.
 */
function refuseMocksInLiveBuild(): Plugin {
  return {
    name: 'ciphertrace-refuse-mocks-in-live',
    configResolved(config) {
      const profile =
        process.env.VITE_APP_PROFILE ??
        config.env.VITE_APP_PROFILE ??
        'live';

      const mocksEnabled =
        (process.env.VITE_TEST_MOCKS ??
          config.env.VITE_TEST_MOCKS) === 'true';

      if (
        config.command === 'build' &&
        profile !== 'test' &&
        mocksEnabled
      ) {
        throw new Error(
          '[CipherTrace F22] Security gate failure: VITE_TEST_MOCKS=true is forbidden in live/production builds.'
        );
      }

      if (profile === 'live' && mocksEnabled) {
        throw new Error(
          '[CipherTrace F22] Security gate failure: VITE_APP_PROFILE=live cannot run with VITE_TEST_MOCKS=true.'
        );
      }
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const cert = command === 'serve' ? process.env.CIPHERTRACE_LOCAL_TLS_CERT : undefined;
  const key = command === 'serve' ? process.env.CIPHERTRACE_LOCAL_TLS_KEY : undefined;
  if (Boolean(cert) !== Boolean(key)) {
    throw new Error('Set both CIPHERTRACE_LOCAL_TLS_CERT and CIPHERTRACE_LOCAL_TLS_KEY');
  }
  return {
    plugins: [react(), refuseMocksInLiveBuild(), localAcceptance()],

    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      // React Refresh needs an inline preamble, which the acceptance CSP blocks.
      ...(command === 'serve' && mode === 'local-acceptance' ? { hmr: false } : {}),
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/local-acceptance-browser.mjs'] },
      ...(cert && key ? { https: { cert: readFileSync(cert), key: readFileSync(key) } } : {}),

      allowedHosts: [
        'carpet-households-combined-pockets.trycloudflare.com',
        'referring-tables-controlling-spears.trycloudflare.com',
      ],

      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },

      proxy: {
        '/api/v1': {
          target:
            process.env.VITE_API_PROXY_TARGET ||
            'https://127.0.0.1:8443',
          changeOrigin: false,
          secure: true,
        },
      },
    },

    build: {
      sourcemap: false,
      target: 'es2022',

      rollupOptions: {
        output: {
          manualChunks: {
            three: ['three'],
            react: ['react', 'react-dom', 'react-router-dom'],
          },
        },
      },
    },
  };
});
