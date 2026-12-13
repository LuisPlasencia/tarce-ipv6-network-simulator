import { DECIMAL_SEPARATOR, localeTag } from '../../i18n/language.js';

export function formatNumber(value, decimals = 1) {
  return value.toFixed(decimals).replace('.', DECIMAL_SEPARATOR);
}

export function formatMilliseconds(seconds) {
  return `${formatNumber(seconds * 1000, 1)} ms`;
}

export function formatSimulatedTime(seconds) {
  return `${formatNumber(seconds, 1)} s`;
}

export function formatBytes(bytes) {
  if (bytes >= 1e6) return `${formatNumber(bytes / 1e6, 2)} MB`;
  if (bytes >= 1e3) return `${formatNumber(bytes / 1e3, 1)} kB`;
  return `${Math.round(bytes)} B`;
}

export function formatPercent(share, decimals = 0) {
  return `${formatNumber(share * 100, decimals)} %`;
}

export function describePeerReference(reference) {
  return reference ? `${reference.peerId} (#${reference.chordId})` : '—';
}

export function shortHash(hashHex, length = 10) {
  return hashHex ? `${hashHex.slice(0, length)}…` : '—';
}

export function formatInteger(value) {
  return Math.round(value).toLocaleString(localeTag());
}

export function formatCoins(amount, coin = 'TRC') {
  return `${formatInteger(amount)} ${coin}`;
}

// Leading zero hex digits are what a reader looks at first in a proof of work
export function splitLeadingZeros(hashHex) {
  const zeros = hashHex.match(/^0*/)[0];
  return { zeros, rest: hashHex.slice(zeros.length) };
}
