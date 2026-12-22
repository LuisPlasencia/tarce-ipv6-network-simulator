import { DECIMAL_SEPARATOR } from '../../i18n/language.js';

export function formatDecimal(value, decimals = 1) {
  return value.toFixed(decimals).replace('.', DECIMAL_SEPARATOR);
}

// Whole numbers and large values need no decimals
export function formatAmount(value) {
  return formatDecimal(value, value >= 100 || Math.abs(value - Math.round(value)) < 0.05 ? 0 : 1);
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
