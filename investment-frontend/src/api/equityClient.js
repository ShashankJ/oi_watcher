import axios from 'axios';

const AUTH_ERROR_CODES = new Set(['UNAUTHORIZED', 'EQUITY_AUTH_UNCONFIGURED', 'OWNER_AUTH_REQUIRED', 'FORBIDDEN_USER']);

export class EquityApiError extends Error {
  constructor({
    message,
    code = 'REQUEST_FAILED',
    status = null,
    details = null,
    meta = null,
    isCanceled = false,
    isTimeout = false,
    isAuthError = false,
    isAmbiguousMutation = false,
  }) {
    super(message);
    this.name = 'EquityApiError';
    this.code = code;
    this.status = status;
    this.details = details;
    this.meta = meta;
    this.isCanceled = isCanceled;
    this.isTimeout = isTimeout;
    this.isAuthError = isAuthError;
    this.isAmbiguousMutation = isAmbiguousMutation;
  }
}

function createSameOriginClient() {
  return axios.create({
    baseURL: '/api/v1/equity',
    timeout: 30000,
    withCredentials: true,
    headers: {
      Accept: 'application/json',
    },
  });
}

const httpClient = createSameOriginClient();

export function normalizeEquityError(err, { isMutation = false } = {}) {
  if (err instanceof EquityApiError) {
    return err;
  }
  if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError') {
    return new EquityApiError({
      message: 'Request canceled',
      code: 'CANCELED',
      isCanceled: true,
    });
  }

  const isTimeout = err?.code === 'ECONNABORTED';
  const status = err?.response?.status ?? null;
  const payload = err?.response?.data;

  if (payload && typeof payload === 'object' && payload.error && typeof payload.error === 'object') {
    const code = String(payload.error.code || 'API_ERROR');
    const message = String(payload.error.message || 'Request failed');
    const isAuthError = status === 401 || status === 403 || AUTH_ERROR_CODES.has(code);
    return new EquityApiError({
      message,
      code,
      status,
      details: payload.error.details ?? null,
      meta: payload.meta ?? null,
      isAuthError,
      isTimeout,
      isAmbiguousMutation: Boolean(isMutation && (isTimeout || status === null || status >= 502)),
    });
  }

  if (status === 401 || status === 403) {
    return new EquityApiError({
      message: 'Owner session expired or access denied.',
      code: status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
      status,
      isAuthError: true,
    });
  }

  if (status === 413) {
    return new EquityApiError({
      message: 'Upload exceeds the maximum allowed size.',
      code: 'PAYLOAD_TOO_LARGE',
      status,
    });
  }

  if (status === 503) {
    return new EquityApiError({
      message: 'Private equity service or authentication is unavailable.',
      code: 'SERVICE_UNAVAILABLE',
      status,
      isAuthError: false,
      isAmbiguousMutation: isMutation,
    });
  }

  if (isTimeout) {
    return new EquityApiError({
      message: isMutation
        ? 'Request timed out with an unknown server outcome. Refresh before retrying to avoid duplicate changes.'
        : 'Request timed out while contacting the equity API.',
      code: 'TIMEOUT',
      status,
      isTimeout: true,
      isAmbiguousMutation: isMutation,
    });
  }

  return new EquityApiError({
    message: isMutation
      ? 'Network error during write. Refresh and verify current state before retrying.'
      : 'Unable to reach the private equity API.',
    code: 'NETWORK_ERROR',
    status,
    isAmbiguousMutation: isMutation && status === null,
  });
}

function parseEnvelope(response) {
  const body = response?.data;
  if (!body || typeof body !== 'object' || !('data' in body)) {
    throw new EquityApiError({
      message: 'Unexpected response envelope from equity API.',
      code: 'INVALID_ENVELOPE',
      status: response?.status ?? null,
    });
  }
  return {
    data: body.data,
    meta: body.meta || { as_of: null, stale: true },
  };
}

async function request(config, { isMutation = false } = {}) {
  try {
    const response = await httpClient.request(config);
    return parseEnvelope(response);
  } catch (err) {
    throw normalizeEquityError(err, { isMutation });
  }
}

function mutationHeaders(extra = {}) {
  return {
    'X-Equity-Client': '1',
    ...extra,
  };
}

export async function fetchAllPages(fetchPage, { pageSize = 200, signal } = {}) {
  const first = await fetchPage({ page: 1, pageSize, signal });
  const totalPages = Math.max(1, Number(first.meta?.pagination?.total_pages || 1));
  if (totalPages <= 1) {
    return { pages: [first], firstMeta: first.meta };
  }

  const remainingPromises = [];
  for (let page = 2; page <= totalPages; page += 1) {
    remainingPromises.push(fetchPage({ page, pageSize, signal }));
  }
  const rest = await Promise.all(remainingPromises);
  return {
    pages: [first, ...rest],
    firstMeta: first.meta,
  };
}

export const equityClient = {
  getPipelineStatus(date, signal) {
    return request({
      method: 'GET',
      url: '/pipeline/status',
      params: date ? { date } : undefined,
      signal,
    });
  },

  getRegime(signal) {
    return request({
      method: 'GET',
      url: '/regime',
      signal,
    });
  },

  getPortfolioPage({ page = 1, pageSize = 50, symbol, brokerAccount, signal } = {}) {
    return request({
      method: 'GET',
      url: '/portfolio',
      params: {
        page,
        page_size: pageSize,
        ...(symbol ? { symbol } : {}),
        ...(brokerAccount ? { broker_account: brokerAccount } : {}),
      },
      signal,
    });
  },

  async getPortfolioAll(signal) {
    const { pages, firstMeta } = await fetchAllPages(
      ({ page, pageSize, signal: s }) => equityClient.getPortfolioPage({ page, pageSize, signal: s }),
      { pageSize: 200, signal }
    );
    const holdings = pages.flatMap((p) => p.data?.holdings || []);
    const summary = pages[0]?.data?.summary || null;
    const anyStale = pages.some((p) => Boolean(p.meta?.stale));
    return {
      data: { summary, holdings },
      meta: { ...firstMeta, stale: anyStale },
    };
  },

  upsertHolding(payload) {
    return request(
      {
        method: 'POST',
        url: '/portfolio',
        data: payload,
        headers: mutationHeaders({ 'Content-Type': 'application/json' }),
      },
      { isMutation: true }
    );
  },

  deleteHolding(symbol, { brokerAccount, confirmAll = false } = {}) {
    return request(
      {
        method: 'DELETE',
        url: `/portfolio/${encodeURIComponent(symbol)}`,
        params: {
          ...(brokerAccount ? { broker_account: brokerAccount } : {}),
          ...(confirmAll ? { confirm_all: 'true' } : {}),
        },
        headers: mutationHeaders(),
      },
      { isMutation: true }
    );
  },

  uploadPortfolioCsv(formData) {
    return request(
      {
        method: 'POST',
        url: '/portfolio/upload',
        data: formData,
        timeout: 60000,
        headers: mutationHeaders({ 'Content-Type': undefined }),
      },
      { isMutation: true }
    );
  },

  getWatchlistPage({ page = 1, pageSize = 50, signal } = {}) {
    return request({
      method: 'GET',
      url: '/watchlist',
      params: { page, page_size: pageSize },
      signal,
    });
  },

  async getWatchlistAll(signal) {
    const { pages, firstMeta } = await fetchAllPages(
      ({ page, pageSize, signal: s }) => equityClient.getWatchlistPage({ page, pageSize, signal: s }),
      { pageSize: 200, signal }
    );
    const items = pages.flatMap((p) => p.data?.items || []);
    const anyStale = pages.some((p) => Boolean(p.meta?.stale));
    return {
      data: { items },
      meta: { ...firstMeta, stale: anyStale },
    };
  },

  addWatchlistItem(payload) {
    return request(
      {
        method: 'POST',
        url: '/watchlist',
        data: payload,
        headers: mutationHeaders({ 'Content-Type': 'application/json' }),
      },
      { isMutation: true }
    );
  },

  deleteWatchlistItem(symbol) {
    return request(
      {
        method: 'DELETE',
        url: `/watchlist/${encodeURIComponent(symbol)}`,
        headers: mutationHeaders(),
      },
      { isMutation: true }
    );
  },

  searchSymbols(q, { limit = 20, signal } = {}) {
    return request({
      method: 'GET',
      url: '/symbols/search',
      params: { q, limit },
      signal,
    });
  },

  getBackfillStatus(symbol, signal) {
    return request({
      method: 'GET',
      url: `/backfills/${encodeURIComponent(symbol)}`,
      signal,
    });
  },

  getSignalsPage({ page = 1, pageSize = 50, strategy, signalFilter, minScore, signal } = {}) {
    return request({
      method: 'GET',
      url: '/signals',
      params: {
        page,
        page_size: pageSize,
        ...(strategy ? { strategy } : {}),
        ...(signalFilter ? { signal: signalFilter } : {}),
        ...(minScore !== undefined && minScore !== '' ? { min_score: minScore } : {}),
      },
      signal,
    });
  },

  async getSignalsAll({ strategy, signalFilter, minScore, signal } = {}) {
    const { pages, firstMeta } = await fetchAllPages(
      ({ page, pageSize, signal: s }) =>
        equityClient.getSignalsPage({ page, pageSize, strategy, signalFilter, minScore, signal: s }),
      { pageSize: 200, signal }
    );
    const signals = pages.flatMap((p) => p.data?.signals || []);
    const anyStale = pages.some((p) => Boolean(p.meta?.stale));
    return {
      data: { signals },
      meta: { ...firstMeta, stale: anyStale },
    };
  },

  getSymbolHistory(symbol, { startDate, endDate, strategy, limit = 90, signal } = {}) {
    return request({
      method: 'GET',
      url: `/signals/${encodeURIComponent(symbol)}/history`,
      params: {
        limit,
        ...(startDate ? { start_date: startDate } : {}),
        ...(endDate ? { end_date: endDate } : {}),
        ...(strategy ? { strategy } : {}),
      },
      signal,
    });
  },

  getStrategies(signal) {
    return request({
      method: 'GET',
      url: '/strategies',
      signal,
    });
  },

  submitBacktest(payload) {
    return request(
      {
        method: 'POST',
        url: '/backtest',
        data: payload,
        headers: mutationHeaders({ 'Content-Type': 'application/json' }),
      },
      { isMutation: true }
    );
  },

  getBacktestRun(runId, { curveLimit = 2000, tradesLimit = 1000, signal } = {}) {
    return request({
      method: 'GET',
      url: `/backtest/${encodeURIComponent(runId)}`,
      params: {
        curve_limit: curveLimit,
        trades_limit: tradesLimit,
      },
      signal,
    });
  },
};
