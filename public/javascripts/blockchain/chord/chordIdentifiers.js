import { sha256, utf8Bytes } from '../crypto/sha256.js';

// A real deployment uses 160 bits; 8 bits (256 positions) keep the ring and the finger tables readable on screen
export const RING_BITS = 8;
export const RING_SIZE = 2 ** RING_BITS;
export const P2P_PORT = 9000;

function topBitsOfHash(text) {
  const hash = sha256(utf8Bytes(text));
  return ((hash[0] << 8) | hash[1]) >> (16 - RING_BITS);
}

// ID = H(IPv6 ‖ port) mod 2^m. With "prefixOnly" only the /64 prefix counts, so one site gets one position
export function computePeerChordId(address, port, { prefix = null, prefixOnly = false } = {}) {
  return prefixOnly && prefix ? topBitsOfHash(prefix) : topBitsOfHash(`${address}|${port}`);
}

export function computeKeyChordId(keyText) {
  return topBitsOfHash(keyText);
}

export function ringAdd(identifier, offset) {
  return (((identifier + offset) % RING_SIZE) + RING_SIZE) % RING_SIZE;
}

export function clockwiseDistance(from, to) {
  return ringAdd(to, -from);
}

// x ∈ (start, end) going clockwise; when start === end the interval is the whole ring except that point
export function isInOpenInterval(value, start, end) {
  if (start === end) {
    return value !== start;
  }
  return clockwiseDistance(start, value) > 0 && clockwiseDistance(start, value) < clockwiseDistance(start, end);
}

// x ∈ (start, end]
export function isInHalfOpenInterval(value, start, end) {
  if (start === end) {
    return true;
  }
  return isInOpenInterval(value, start, end) || value === end;
}

export function fingerStart(identifier, fingerIndex) {
  return ringAdd(identifier, 2 ** fingerIndex);
}
