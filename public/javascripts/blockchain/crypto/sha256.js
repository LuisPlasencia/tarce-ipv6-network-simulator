// SHA-256 (FIPS 180-4) written out so that mining can run synchronously in the Worker and show its intermediate state
const ROUND_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);
const INITIAL_STATE = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
const BLOCK_BYTES = 64;

const messageSchedule = new Uint32Array(64);

function rotateRight(value, bits) {
  return (value >>> bits) | (value << (32 - bits));
}

// Processes one 64-byte block (bytes[offset..offset+63]) and updates the eight state words in place
function compressBlock(state, bytes, offset) {
  const schedule = messageSchedule;
  for (let index = 0; index < 16; index += 1) {
    const position = offset + index * 4;
    schedule[index] = (bytes[position] << 24) | (bytes[position + 1] << 16) | (bytes[position + 2] << 8) | bytes[position + 3];
  }
  for (let index = 16; index < 64; index += 1) {
    const older = schedule[index - 15];
    const recent = schedule[index - 2];
    const sigma0 = rotateRight(older, 7) ^ rotateRight(older, 18) ^ (older >>> 3);
    const sigma1 = rotateRight(recent, 17) ^ rotateRight(recent, 19) ^ (recent >>> 10);
    schedule[index] = (schedule[index - 16] + sigma0 + schedule[index - 7] + sigma1) | 0;
  }
  let a = state[0], b = state[1], c = state[2], d = state[3], e = state[4], f = state[5], g = state[6], h = state[7];
  for (let index = 0; index < 64; index += 1) {
    const bigSigma1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
    const choice = (e & f) ^ (~e & g);
    const temporary1 = (h + bigSigma1 + choice + ROUND_CONSTANTS[index] + schedule[index]) | 0;
    const bigSigma0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
    const majority = (a & b) ^ (a & c) ^ (b & c);
    const temporary2 = (bigSigma0 + majority) | 0;
    h = g; g = f; f = e; e = (d + temporary1) | 0; d = c; c = b; b = a; a = (temporary1 + temporary2) | 0;
  }
  state[0] = (state[0] + a) | 0; state[1] = (state[1] + b) | 0; state[2] = (state[2] + c) | 0; state[3] = (state[3] + d) | 0;
  state[4] = (state[4] + e) | 0; state[5] = (state[5] + f) | 0; state[6] = (state[6] + g) | 0; state[7] = (state[7] + h) | 0;
}

function padMessage(messageBytes) {
  const paddedLength = Math.ceil((messageBytes.length + 9) / BLOCK_BYTES) * BLOCK_BYTES;
  const padded = new Uint8Array(paddedLength);
  padded.set(messageBytes);
  padded[messageBytes.length] = 0x80;
  const bitLength = messageBytes.length * 8;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);
  return padded;
}

function stateToBytes(state) {
  const output = new Uint8Array(32);
  for (let index = 0; index < 8; index += 1) {
    output[index * 4] = state[index] >>> 24;
    output[index * 4 + 1] = (state[index] >>> 16) & 0xff;
    output[index * 4 + 2] = (state[index] >>> 8) & 0xff;
    output[index * 4 + 3] = state[index] & 0xff;
  }
  return output;
}

export function sha256(messageBytes) {
  const padded = padMessage(messageBytes);
  const state = new Uint32Array(INITIAL_STATE);
  for (let offset = 0; offset < padded.length; offset += BLOCK_BYTES) {
    compressBlock(state, padded, offset);
  }
  return stateToBytes(state);
}

export function doubleSha256(messageBytes) {
  return sha256(sha256(messageBytes));
}

// Mining hashes an 80-byte header whose first 64 bytes never change while the nonce does: that half is compressed
// once (the "midstate", as real miners do) and each attempt only redoes the second block and the outer hash
export function createHeaderHasher(headerBytes) {
  if (headerBytes.length !== 80) {
    throw new Error('The block header must be 80 bytes long');
  }
  const midstate = new Uint32Array(INITIAL_STATE);
  compressBlock(midstate, headerBytes, 0);
  const tailBlock = padMessage(headerBytes).subarray(64, 128).slice();
  const innerState = new Uint32Array(8);
  const outerBlock = padMessage(new Uint8Array(32));
  const outerState = new Uint32Array(8);
  return function hashWithNonce(nonce) {
    tailBlock[12] = nonce & 0xff;
    tailBlock[13] = (nonce >>> 8) & 0xff;
    tailBlock[14] = (nonce >>> 16) & 0xff;
    tailBlock[15] = (nonce >>> 24) & 0xff;
    innerState.set(midstate);
    compressBlock(innerState, tailBlock, 0);
    outerBlock.set(stateToBytes(innerState), 0);
    outerState.set(INITIAL_STATE);
    compressBlock(outerState, outerBlock, 0);
    return stateToBytes(outerState);
  };
}

const textEncoder = new TextEncoder();

export function utf8Bytes(text) {
  return textEncoder.encode(text);
}

export function bytesToHex(bytes) {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

export function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

export function concatBytes(...parts) {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

export function sha256Hex(text) {
  return bytesToHex(sha256(utf8Bytes(text)));
}
