import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TLSSocket } from 'node:tls';
import type { Plugin } from 'vite';

export const acceptancePath = '/__ciphertrace_local__/acceptance.mjs';
const acceptanceHost = 'localhost:5173';
const acceptanceOrigin = 'https://' + acceptanceHost;

export function readPageCsp() {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const policy = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?\s*>/)?.[1];
  if (!policy) throw new Error('Missing application Content Security Policy');
  return policy;
}

export function acceptanceMiddleware(enabled: boolean, readHelper: () => Buffer) {
  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    if (request.url?.split('?')[0] !== acceptancePath) return next();

    response.setHeader('Cache-Control', 'no-store');
    const socket = request.socket as TLSSocket;
    if (!enabled || request.url !== acceptancePath || request.method !== 'GET' ||
        socket.encrypted !== true || socket.localAddress !== '127.0.0.1' ||
        socket.remoteAddress !== '127.0.0.1' || request.headers.host !== acceptanceHost ||
        (request.headers.origin !== undefined && request.headers.origin !== acceptanceOrigin) ||
        (request.headers['sec-fetch-site'] !== undefined &&
         !['same-origin', 'none'].includes(String(request.headers['sec-fetch-site'])))) {
      response.statusCode = 404;
      return response.end();
    }

    response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.end(readHelper());
  };
}

export function localAcceptance(): Plugin {
  const readHelper = () => readFileSync(new URL('../../../scripts/local-acceptance-browser.mjs', import.meta.url));
  return {
    name: 'ciphertrace-local-acceptance-module',
    configureServer(server) {
      const config = server.config;
      const enabled = config.mode === 'local-acceptance' && !config.isProduction &&
        (process.env.VITE_APP_PROFILE ?? config.env.VITE_APP_PROFILE) === 'local-acceptance' &&
        config.server.host === '127.0.0.1' && config.server.port === 5173 &&
        config.server.strictPort && Boolean(config.server.https);

      if (enabled && (process.env.VITE_TEST_MOCKS ?? config.env.VITE_TEST_MOCKS) === 'true')
        throw new Error('Local acceptance requires the real gateway');

      // Apply exactly the existing document policy as a header in this mode.
      if (enabled) config.server.headers = { ...config.server.headers, 'Content-Security-Policy': readPageCsp() };
      server.middlewares.use(acceptanceMiddleware(enabled, readHelper));
    },
    configurePreviewServer(server) {
      server.middlewares.use(acceptanceMiddleware(false, readHelper));
    },
  };
}
