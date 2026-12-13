import { DECIMAL_SEPARATOR } from '../../i18n/language.js';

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
