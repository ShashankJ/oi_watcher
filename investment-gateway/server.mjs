import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { pathToFileURL } from 'node:url';

const STRIPPED_REQUEST_HEADERS = new Set([
  'authorization',
  'cookie',
  'connection',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'tailscale-user-login',
  'tailscale-user-name',
  'tailscale-user-profile-pic',
  'tailscale-headers-info',
  'x-forwarded-user',
  'x-forwarded-email',
  'x-auth-request-user',
  'x-auth-request-email',
  'x-original-url',
  'x-rewrite-url',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'access-control-allow-origin',
  'access-control-allow-credentials',
  'access-control-allow-headers',
  'access-control-allow-methods',
  'access-control-expose-headers',
  'access-control-max-age',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'server',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'x-powered-by',
]);

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SAFE_READ_METHODS = new Set(['GET', 'HEAD']);

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

function parseCsvSet(raw = '') {
  return new Set(
    String(raw)
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function loadGatewayConfig(env = process.env) {
  const maxBytesRaw = Number(env.EQUITY_MAX_UPLOAD_BYTES || 4 * 1024 * 1024);
  const maxUploadBytes = Number.isFinite(maxBytesRaw) && maxBytesRaw > 0 ? maxBytesRaw : 4 * 1024 * 1024;
  return {
    ownerLogin: String(env.EQUITY_OWNER_LOGIN || '').trim().toLowerCase(),
    apiToken: String(env.EQUITY_API_TOKEN || '').trim(),
    allowedHosts: parseCsvSet(env.EQUITY_ALLOWED_HOSTS || ''),
    identityHeader: String(env.EQUITY_IDENTITY_HEADER || 'tailscale-user-login').trim().toLowerCase(),
    trustedProxyIps: parseCsvSet(env.EQUITY_TRUSTED_PROXY_IPS || ''),
    requireHttpsOrigin: String(env.EQUITY_REQUIRE_HTTPS_ORIGIN || 'true').trim().toLowerCase() !== 'false',
    frontendUpstream: String(env.EQUITY_FRONTEND_URL || 'http://investment-frontend:80').trim(),
    backendUpstream: String(env.EQUITY_BACKEND_URL || 'http://host.docker.internal:5000').trim(),
    bindHost: String(env.EQUITY_GATEWAY_BIND || '0.0.0.0').trim(),
    bindPort: Number(env.EQUITY_GATEWAY_PORT || 8443),
    maxUploadBytes,
  };
}

function timingSafeEquals(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function sendJsonError(res, statusCode, code, message) {
  const body = JSON.stringify({
    error: { code, message },
    meta: { as_of: null, stale: true },
  });
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function normalizePathname(rawUrl) {
  try {
    const parsed = new URL(rawUrl || '/', 'http://placeholder.local');
    const decoded = decodeURIComponent(parsed.pathname);
    if (decoded.includes('\0') || decoded.includes('..') || parsed.pathname.includes('//')) {
      return null;
    }
    return { pathname: parsed.pathname, search: parsed.search || '' };
  } catch {
    return null;
  }
}

function isTrustedOrigin(req, requestHost, config) {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite.toLowerCase() !== 'same-origin') {
    return false;
  }
  const rawOrigin = req.headers.origin;
  if (typeof rawOrigin !== 'string' || !rawOrigin.trim()) {
    return false;
  }
  let parsedOrigin;
  try {
    parsedOrigin = new URL(rawOrigin);
  } catch {
    return false;
  }
  if (config.requireHttpsOrigin && parsedOrigin.protocol !== 'https:') {
    return false;
  }
  if (!config.requireHttpsOrigin && parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    return false;
  }
  return parsedOrigin.host.toLowerCase() === requestHost;
}

export function evaluateGatewayRequest(req, config) {
  if (!config.ownerLogin || !config.apiToken || config.allowedHosts.size === 0) {
    return { ok: false, statusCode: 503, code: 'GATEWAY_UNCONFIGURED', message: 'Private gateway is not configured' };
  }

  if (config.trustedProxyIps.size > 0) {
    const remoteIp = String(req.socket?.remoteAddress || '').toLowerCase();
    if (!config.trustedProxyIps.has(remoteIp)) {
      return { ok: false, statusCode: 403, code: 'UNTRUSTED_HOP', message: 'Direct access to internal gateway is denied' };
    }
  }

  const rawHost = req.headers.host;
  if (typeof rawHost !== 'string' || !rawHost.trim()) {
    return { ok: false, statusCode: 403, code: 'FORBIDDEN_HOST', message: 'Host header is required' };
  }
  const requestHost = rawHost.trim().toLowerCase();
  if (!config.allowedHosts.has(requestHost)) {
    return { ok: false, statusCode: 403, code: 'FORBIDDEN_HOST', message: 'Host is not allowed' };
  }

  const pathInfo = normalizePathname(req.url);
  if (!pathInfo) {
    return { ok: false, statusCode: 400, code: 'INVALID_PATH', message: 'Invalid request path' };
  }

  const { pathname, search } = pathInfo;
  if (pathname.toLowerCase().endsWith('.map')) {
    return { ok: false, statusCode: 404, code: 'NOT_FOUND', message: 'Not found' };
  }

  const isEquityApi = pathname === '/api/v1/equity' || pathname.startsWith('/api/v1/equity/');
  if (!isEquityApi && (pathname === '/api' || pathname.startsWith('/api/'))) {
    return { ok: false, statusCode: 404, code: 'NOT_FOUND', message: 'Not found' };
  }

  const rawIdentity = req.headers[config.identityHeader];
  if (typeof rawIdentity !== 'string' || !rawIdentity.trim() || rawIdentity.includes(',')) {
    return { ok: false, statusCode: 401, code: 'OWNER_AUTH_REQUIRED', message: 'Verified owner identity is required' };
  }
  const suppliedIdentity = rawIdentity.trim().toLowerCase();
  if (!timingSafeEquals(suppliedIdentity, config.ownerLogin)) {
    return { ok: false, statusCode: 403, code: 'FORBIDDEN_USER', message: 'Access restricted to configured owner' };
  }

  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return { ok: false, statusCode: 403, code: 'CORS_DISABLED', message: 'Cross-origin preflight is disabled' };
  }

  if (!isEquityApi) {
    if (!SAFE_READ_METHODS.has(method)) {
      return { ok: false, statusCode: 405, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed on static assets' };
    }
    return { ok: true, target: 'frontend', pathname, search };
  }

  if (!SAFE_READ_METHODS.has(method) && !MUTATING_METHODS.has(method)) {
    return { ok: false, statusCode: 405, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' };
  }

  if (MUTATING_METHODS.has(method)) {
    if (!isTrustedOrigin(req, requestHost, config)) {
      return { ok: false, statusCode: 403, code: 'CSRF_ORIGIN_REJECTED', message: 'Cross-origin or missing Origin mutation rejected' };
    }
    if (req.headers['x-equity-client'] !== '1') {
      return { ok: false, statusCode: 403, code: 'CSRF_HEADER_REQUIRED', message: 'Missing required client header' };
    }
  }

  return { ok: true, target: 'backend', pathname, search };
}

function buildUpstreamHeaders(req, upstreamUrl, injectBearerToken) {
  const out = {};
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (STRIPPED_REQUEST_HEADERS.has(lower) || value === undefined) {
      continue;
    }
    out[lower] = value;
  }
  out.host = upstreamUrl.host;
  if (injectBearerToken) {
    out.authorization = `Bearer ${injectBearerToken}`;
  }
  return out;
}

export function createGatewayServer(configOverrides = {}) {
  const config = { ...loadGatewayConfig(), ...configOverrides };
  const frontendUrl = new URL(config.frontendUpstream);
  const backendUrl = new URL(config.backendUpstream);

  return http.createServer((req, res) => {
    const decision = evaluateGatewayRequest(req, config);
    const safePath = (req.url || '/').split('?')[0];

    if (!decision.ok) {
      console.info(`[gateway] ${req.method} ${safePath} -> ${decision.statusCode} (${decision.code})`);
      sendJsonError(res, decision.statusCode, decision.code, decision.message);
      return;
    }

    const declaredLength = Number(req.headers['content-length']);
    if (Number.isFinite(declaredLength) && declaredLength > config.maxUploadBytes) {
      console.info(`[gateway] ${req.method} ${safePath} -> 413 (CONTENT_LENGTH_EXCEEDED)`);
      sendJsonError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds gateway limit');
      return;
    }

    const upstreamBase = decision.target === 'backend' ? backendUrl : frontendUrl;
    const transport = upstreamBase.protocol === 'https:' ? https : http;
    const headers = buildUpstreamHeaders(
      req,
      upstreamBase,
      decision.target === 'backend' ? config.apiToken : null
    );

    let abortedForSize = false;
    let totalBytes = 0;

    const proxyReq = transport.request(
      {
        protocol: upstreamBase.protocol,
        hostname: upstreamBase.hostname,
        port: upstreamBase.port || (upstreamBase.protocol === 'https:' ? 443 : 80),
        method: req.method,
        path: `${decision.pathname}${decision.search}`,
        headers,
      },
      (proxyRes) => {
        if (abortedForSize || res.headersSent) {
          proxyRes.resume();
          return;
        }
        const cleanHeaders = {};
        for (const [key, value] of Object.entries(proxyRes.headers)) {
          if (STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase()) || value === undefined) {
            continue;
          }
          cleanHeaders[key] = value;
        }
        Object.assign(cleanHeaders, SECURITY_HEADERS);
        console.info(`[gateway] ${req.method} ${decision.pathname} -> ${proxyRes.statusCode} (${decision.target})`);
        res.writeHead(proxyRes.statusCode || 502, cleanHeaders);
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('error', () => {
      if (!res.headersSent) {
        console.info(`[gateway] ${req.method} ${decision.pathname} -> 502 (UPSTREAM_UNAVAILABLE)`);
        sendJsonError(res, 502, 'UPSTREAM_UNAVAILABLE', 'Upstream service is unavailable');
      }
    });

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > config.maxUploadBytes) {
        abortedForSize = true;
        proxyReq.destroy();
        if (!res.headersSent) {
          console.info(`[gateway] ${req.method} ${decision.pathname} -> 413 (STREAM_LIMIT_EXCEEDED)`);
          sendJsonError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds gateway limit');
        }
        req.destroy();
      }
    });

    req.on('end', () => {
      if (!abortedForSize) {
        proxyReq.end();
      }
    });

    req.on('aborted', () => {
      proxyReq.destroy();
    });

    req.pipe(proxyReq, { end: false });
  });
}

function main() {
  const config = loadGatewayConfig();
  if (!config.ownerLogin || !config.apiToken || config.allowedHosts.size === 0) {
    console.warn(
      '[gateway] Starting in CLOSED state: configure EQUITY_OWNER_LOGIN, EQUITY_API_TOKEN, and EQUITY_ALLOWED_HOSTS.'
    );
  }
  const server = createGatewayServer(config);
  server.listen(config.bindPort, config.bindHost, () => {
    console.info(
      `[gateway] Listening on ${config.bindHost}:${config.bindPort} (frontend=${config.frontendUpstream}, backend=${config.backendUpstream})`
    );
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
