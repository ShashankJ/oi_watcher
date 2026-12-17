import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createGatewayServer } from '../server.mjs';

function startMockServer(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function rawRequest(port, { method = 'GET', path = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method,
        path,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test('investment gateway enforces owner identity, host allowlist, CSRF, header stripping, and fail-closed defaults', async () => {
  const seenFrontendHeaders = [];
  const seenBackendHeaders = [];

  const frontend = await startMockServer((req, res) => {
    seenFrontendHeaders.push({ url: req.url, headers: req.headers });
    res.writeHead(200, { 'Content-Type': 'text/html', 'Access-Control-Allow-Origin': '*' });
    res.end('<html>private spa</html>');
  });

  const backend = await startMockServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      seenBackendHeaders.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': 'https://evil.example',
      });
      res.end(JSON.stringify({ data: { ok: true }, meta: { stale: false } }));
    });
  });

  const closedGateway = await startMockServer();
  closedGateway.server.close();

  const unconfigured = createGatewayServer({
    ownerLogin: '',
    apiToken: '',
    allowedHosts: new Set(),
    frontendUpstream: frontend.url,
    backendUpstream: backend.url,
  });
  await new Promise((r) => unconfigured.listen(0, '127.0.0.1', r));
  const unconfPort = unconfigured.address().port;
  const closedRes = await rawRequest(unconfPort, { path: '/', headers: { Host: 'invest.ts.net' } });
  assert.equal(closedRes.status, 503);
  unconfigured.close();

  const gateway = createGatewayServer({
    ownerLogin: 'owner@example.com',
    apiToken: 'super-secret-equity-token',
    allowedHosts: new Set(['invest.ts.net']),
    frontendUpstream: frontend.url,
    backendUpstream: backend.url,
    maxUploadBytes: 1024,
  });
  await new Promise((r) => gateway.listen(0, '127.0.0.1', r));
  const port = gateway.address().port;

  try {
    // 1. Missing identity -> 401 on HTML, JS, API
    for (const path of ['/', '/static/js/main.js', '/api/v1/equity/portfolio']) {
      const r = await rawRequest(port, { path, headers: { Host: 'invest.ts.net' } });
      assert.equal(r.status, 401);
      assert.equal(seenFrontendHeaders.length, 0);
      assert.equal(seenBackendHeaders.length, 0);
    }

    // 2. Wrong tailnet user -> 403
    const otherUser = await rawRequest(port, {
      path: '/',
      headers: { Host: 'invest.ts.net', 'Tailscale-User-Login': 'other@example.com' },
    });
    assert.equal(otherUser.status, 403);

    // 3. Forged multi-header or untrusted host -> 403
    const badHost = await rawRequest(port, {
      path: '/',
      headers: { Host: 'public-trading.ts.net', 'Tailscale-User-Login': 'owner@example.com' },
    });
    assert.equal(badHost.status, 403);

    // 4. Source map and non-equity API blocked -> 404
    const mapRes = await rawRequest(port, {
      path: '/static/js/main.js.map',
      headers: { Host: 'invest.ts.net', 'Tailscale-User-Login': 'owner@example.com' },
    });
    assert.equal(mapRes.status, 404);

    const tradingRes = await rawRequest(port, {
      path: '/api/oi_pcr',
      headers: { Host: 'invest.ts.net', 'Tailscale-User-Login': 'owner@example.com' },
    });
    assert.equal(tradingRes.status, 404);

    // 5. Valid owner GET HTML -> no bearer token sent to frontend, security headers applied
    const htmlRes = await rawRequest(port, {
      path: '/',
      headers: {
        Host: 'invest.ts.net',
        'Tailscale-User-Login': 'OWNER@example.com',
        Authorization: 'Bearer forged-client-token',
      },
    });
    assert.equal(htmlRes.status, 200);
    assert.equal(seenFrontendHeaders.length, 1);
    assert.equal(seenFrontendHeaders[0].headers.authorization, undefined);
    assert.equal(seenFrontendHeaders[0].headers['tailscale-user-login'], undefined);
    assert.equal(htmlRes.headers['cache-control'], 'no-store, no-cache, must-revalidate, private');
    assert.equal(htmlRes.headers['x-frame-options'], 'DENY');
    assert.equal(htmlRes.headers['access-control-allow-origin'], undefined);

    // 6. Cross-origin POST or missing X-Equity-Client -> 403
    const crossOrigin = await rawRequest(port, {
      method: 'POST',
      path: '/api/v1/equity/portfolio/upload',
      headers: {
        Host: 'invest.ts.net',
        'Tailscale-User-Login': 'owner@example.com',
        Origin: 'https://evil.example',
        'Sec-Fetch-Site': 'cross-site',
        'X-Equity-Client': '1',
      },
      body: 'symbol,qty,avg_price\n',
    });
    assert.equal(crossOrigin.status, 403);

    // 7. Valid owner same-origin mutation -> server injects bearer token, strips CORS
    const okMut = await rawRequest(port, {
      method: 'POST',
      path: '/api/v1/equity/portfolio',
      headers: {
        Host: 'invest.ts.net',
        'Tailscale-User-Login': 'owner@example.com',
        Origin: 'https://invest.ts.net',
        'Sec-Fetch-Site': 'same-origin',
        'X-Equity-Client': '1',
        'Content-Type': 'application/json',
        Authorization: 'Bearer stale-client-token',
      },
      body: JSON.stringify({ symbol: 'INFY' }),
    });
    assert.equal(okMut.status, 200);
    assert.equal(seenBackendHeaders.length, 1);
    assert.equal(seenBackendHeaders[0].headers.authorization, 'Bearer super-secret-equity-token');
    assert.equal(seenBackendHeaders[0].headers['tailscale-user-login'], undefined);
    assert.equal(okMut.headers['access-control-allow-origin'], undefined);

    // 8. Oversized upload -> 413
    const big = await rawRequest(port, {
      method: 'POST',
      path: '/api/v1/equity/portfolio/upload',
      headers: {
        Host: 'invest.ts.net',
        'Tailscale-User-Login': 'owner@example.com',
        Origin: 'https://invest.ts.net',
        'Sec-Fetch-Site': 'same-origin',
        'X-Equity-Client': '1',
        'Content-Length': '2048',
      },
      body: 'x'.repeat(2048),
    });
    assert.equal(big.status, 413);
  } finally {
    gateway.close();
    frontend.server.close();
    backend.server.close();
  }
});
