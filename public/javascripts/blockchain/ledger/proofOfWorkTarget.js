const TWO_TO_256 = 1n << 256n;
const MAXIMUM_TARGET = TWO_TO_256 - 1n;

// Difficulty D means D attempts on average: a hash (read as a 256-bit number) wins when it is ≤ target = 2^256 / D − 1
export function targetFromDifficulty(difficulty) {
  const target = TWO_TO_256 / BigInt(Math.max(1, Math.round(difficulty))) - 1n;
  return target > MAXIMUM_TARGET ? MAXIMUM_TARGET : target;
}

export function difficultyFromTarget(target) {
  return Number(TWO_TO_256 / (target + 1n));
}

// "bits": the compact 32-bit form of the target used in the header (1 byte of size + 3 bytes of mantissa)
export function encodeCompactTarget(target) {
  let size = Math.ceil(target.toString(16).length / 2);
  let mantissa = size <= 3 ? Number(target << BigInt(8 * (3 - size))) : Number(target >> BigInt(8 * (size - 3)));
  if (mantissa & 0x800000) {
    mantissa >>= 8;
    size += 1;
  }
  return ((size << 24) | mantissa) >>> 0;
}

export function decodeCompactTarget(bits) {
  const size = bits >>> 24;
  const mantissa = BigInt(bits & 0x7fffff);
  return size <= 3 ? mantissa >> BigInt(8 * (3 - size)) : mantissa << BigInt(8 * (size - 3));
}

export function hashToNumber(hashBytes) {
  let value = 0n;
  for (const byte of hashBytes) {
    value = (value << 8n) | BigInt(byte);
  }
  return value;
}

// Byte comparison avoids building a BigInt for every attempt of the miner
export function hashMeetsTarget(hashBytes, targetBytes) {
  for (let index = 0; index < 32; index += 1) {
    if (hashBytes[index] !== targetBytes[index]) {
      return hashBytes[index] < targetBytes[index];
    }
  }
  return true;
}

export function targetToBytes(target) {
  const bytes = new Uint8Array(32);
  let remaining = target;
  for (let index = 31; index >= 0; index -= 1) {
    bytes[index] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
  return bytes;
}

export function targetToHex(target) {
  return target.toString(16).padStart(64, '0');
}

export function countLeadingZeroBits(hashBytes) {
  let zeroBits = 0;
  for (const byte of hashBytes) {
    if (byte === 0) {
      zeroBits += 8;
      continue;
    }
    return zeroBits + Math.clz32(byte) - 24;
  }
  return zeroBits;
}
