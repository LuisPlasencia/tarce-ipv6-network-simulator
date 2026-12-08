import { DECIMAL_SEPARATOR } from '../../i18n/language.js';

function formatDecimal(value, decimals) {
  return value.toFixed(decimals).replace('.', DECIMAL_SEPARATOR);
}

export function formatMbps(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${formatDecimal(value, value >= 10 || value === 0 ? 0 : 1)} Mbps`;
}

export function formatMs(value) {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : `${formatDecimal(value, 1)} ms`;
}

export function formatPercent(fraction, decimals = 0) {
  return fraction === null || fraction === undefined || !Number.isFinite(fraction) ? '—' : `${formatDecimal(fraction * 100, decimals)} %`;
}
