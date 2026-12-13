import { hmacSha256 } from './hmacSha256.js';
import { bytesToHex, hexToBytes, concatBytes } from './sha256.js';

// The elliptic curve y² = x³ + 7 over the prime field used by Bitcoin (SEC 2), with BigInt arithmetic
const FIELD_PRIME = 2n ** 256n - 2n ** 32n - 977n;
export const CURVE_ORDER = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const GENERATOR = {
  x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n
};

function modulo(value, modulus) {
  const remainder = value % modulus;
  return remainder >= 0n ? remainder : remainder + modulus;
}

function modularInverse(value, modulus) {
  let [oldRemainder, remainder] = [modulo(value, modulus), modulus];
  let [oldCoefficient, coefficient] = [1n, 0n];
  while (remainder !== 0n) {
    const quotient = oldRemainder / remainder;
    [oldRemainder, remainder] = [remainder, oldRemainder - quotient * remainder];
    [oldCoefficient, coefficient] = [coefficient, oldCoefficient - quotient * coefficient];
  }
  return modulo(oldCoefficient, modulus);
}

// null is the point at infinity (the neutral element of the group)
function addPoints(first, second) {
  if (first === null) return second;
  if (second === null) return first;
  if (first.x === second.x && modulo(first.y + second.y, FIELD_PRIME) === 0n) {
    return null;
  }
  const slope = first.x === second.x && first.y === second.y
    ? modulo(3n * first.x * first.x * modularInverse(2n * first.y, FIELD_PRIME), FIELD_PRIME)
    : modulo((second.y - first.y) * modularInverse(second.x - first.x, FIELD_PRIME), FIELD_PRIME);
  const x = modulo(slope * slope - first.x - second.x, FIELD_PRIME);
  return { x, y: modulo(slope * (first.x - x) - first.y, FIELD_PRIME) };
}

function multiplyPoint(point, scalar) {
  let result = null;
  let addend = point;
  let remaining = scalar;
  while (remaining > 0n) {
    if (remaining & 1n) {
      result = addPoints(result, addend);
    }
    addend = addPoints(addend, addend);
    remaining >>= 1n;
  }
  return result;
}

function bigIntToBytes(value) {
  return hexToBytes(value.toString(16).padStart(64, '0'));
}

function bytesToBigInt(bytes) {
  return BigInt(`0x${bytesToHex(bytes) || '0'}`);
}

// Compressed public key: 02 or 03 (parity of y) followed by x
export function derivePublicKey(privateKeyHex) {
  const point = multiplyPoint(GENERATOR, BigInt(`0x${privateKeyHex}`));
  return `${point.y % 2n === 0n ? '02' : '03'}${point.x.toString(16).padStart(64, '0')}`;
}

function decompressPublicKey(publicKeyHex) {
  const x = BigInt(`0x${publicKeyHex.slice(2)}`);
  const ySquared = modulo(x ** 3n + 7n, FIELD_PRIME);
  let y = modularPower(ySquared, (FIELD_PRIME + 1n) / 4n, FIELD_PRIME);
  if ((y % 2n === 0n) !== (publicKeyHex.startsWith('02'))) {
    y = FIELD_PRIME - y;
  }
  return { x, y };
}

function modularPower(base, exponent, modulus) {
  let result = 1n;
  let factor = modulo(base, modulus);
  let remaining = exponent;
  while (remaining > 0n) {
    if (remaining & 1n) result = (result * factor) % modulus;
    factor = (factor * factor) % modulus;
    remaining >>= 1n;
  }
  return result;
}

// RFC 6979: the per-signature secret k comes from the key and the message, so the same message always gets the same
// signature (reproducible runs) and a weak random generator can never leak the private key
function deriveSignatureNonce(privateKey, messageHashBytes) {
  const keyBytes = bigIntToBytes(privateKey);
  const hashBytes = bigIntToBytes(modulo(bytesToBigInt(messageHashBytes), CURVE_ORDER));
  let v = new Uint8Array(32).fill(1);
  let k = new Uint8Array(32);
  k = hmacSha256(k, concatBytes(v, new Uint8Array([0]), keyBytes, hashBytes));
  v = hmacSha256(k, v);
  k = hmacSha256(k, concatBytes(v, new Uint8Array([1]), keyBytes, hashBytes));
  v = hmacSha256(k, v);
  for (;;) {
    v = hmacSha256(k, v);
    const candidate = bytesToBigInt(v);
    if (candidate > 0n && candidate < CURVE_ORDER) {
      return candidate;
    }
    k = hmacSha256(k, concatBytes(v, new Uint8Array([0])));
    v = hmacSha256(k, v);
  }
}

// ECDSA signature (r, s) with s in the lower half of the order, as Bitcoin requires since BIP 62
export function sign(messageHashBytes, privateKeyHex) {
  const privateKey = BigInt(`0x${privateKeyHex}`);
  const hashNumber = bytesToBigInt(messageHashBytes);
  const nonce = deriveSignatureNonce(privateKey, messageHashBytes);
  const r = modulo(multiplyPoint(GENERATOR, nonce).x, CURVE_ORDER);
  let s = modulo(modularInverse(nonce, CURVE_ORDER) * (hashNumber + r * privateKey), CURVE_ORDER);
  if (s > CURVE_ORDER / 2n) {
    s = CURVE_ORDER - s;
  }
  return { r: r.toString(16).padStart(64, '0'), s: s.toString(16).padStart(64, '0') };
}

export function verify(messageHashBytes, signature, publicKeyHex) {
  const r = BigInt(`0x${signature.r}`);
  const s = BigInt(`0x${signature.s}`);
  if (r <= 0n || r >= CURVE_ORDER || s <= 0n || s >= CURVE_ORDER) {
    return false;
  }
  const inverseS = modularInverse(s, CURVE_ORDER);
  const firstFactor = modulo(bytesToBigInt(messageHashBytes) * inverseS, CURVE_ORDER);
  const secondFactor = modulo(r * inverseS, CURVE_ORDER);
  const point = addPoints(multiplyPoint(GENERATOR, firstFactor), multiplyPoint(decompressPublicKey(publicKeyHex), secondFactor));
  return point !== null && modulo(point.x, CURVE_ORDER) === r;
}
