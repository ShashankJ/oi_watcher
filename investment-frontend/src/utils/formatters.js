const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const NUMBER_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function isFiniteNumber(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
}

export function formatINR(value, fallback = 'Unavailable') {
  if (!isFiniteNumber(value)) return fallback;
  return INR_FORMATTER.format(Number(value));
}

export function formatSignedINR(value, fallback = 'Unavailable') {
  if (!isFiniteNumber(value)) return fallback;
  const num = Number(value);
  const formatted = INR_FORMATTER.format(Math.abs(num));
  if (num > 0) return `+${formatted}`;
  if (num < 0) return `-${formatted}`;
  return formatted;
}

export function formatPct(value, { decimals = 2, signed = false, fallback = 'Unavailable' } = {}) {
  if (!isFiniteNumber(value)) return fallback;
  const num = Number(value);
  const absFormatted = Math.abs(num).toFixed(decimals);
  if (signed) {
    if (num > 0) return `+${absFormatted}%`;
    if (num < 0) return `-${absFormatted}%`;
  }
  return `${num.toFixed(decimals)}%`;
}

export function formatPoints(value, { decimals = 2, signed = true, fallback = 'Unavailable' } = {}) {
  if (!isFiniteNumber(value)) return fallback;
  const num = Number(value);
  const absFormatted = Math.abs(num).toFixed(decimals);
  if (signed) {
    if (num > 0) return `+${absFormatted} pp`;
    if (num < 0) return `-${absFormatted} pp`;
  }
  return `${num.toFixed(decimals)} pp`;
}

export function formatNum(value, decimals = 2, fallback = 'Unavailable') {
  if (!isFiniteNumber(value)) return fallback;
  const num = Number(value);
  if (decimals === 0) return NUMBER_FORMATTER.format(Math.round(num));
  return num.toFixed(decimals);
}

export function getPnlColor(value) {
  if (!isFiniteNumber(value)) return 'text.secondary';
  const num = Number(value);
  if (num > 0) return 'success.main';
  if (num < 0) return 'error.main';
  return 'text.primary';
}

export function parseHashState(hashStr = typeof window !== 'undefined' ? window.location.hash : '') {
  const raw = String(hashStr || '').replace(/^#/, '');
  const params = new URLSearchParams(raw);
  return {
    tab: params.get('tab') || 'overview',
    symbol: params.get('symbol') || '',
    run: params.get('run') || '',
  };
}

export function buildHashString({ tab = 'overview', symbol = '', run = '' }) {
  const params = new URLSearchParams();
  if (tab) params.set('tab', tab);
  if (symbol) params.set('symbol', String(symbol).trim().toUpperCase());
  if (run) params.set('run', String(run).trim());
  return `#${params.toString()}`;
}
