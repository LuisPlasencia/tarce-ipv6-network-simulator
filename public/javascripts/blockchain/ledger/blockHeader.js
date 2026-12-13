import { doubleSha256, bytesToHex, hexToBytes } from '../crypto/sha256.js';

// Offsets of the 80-byte header, as in Bitcoin: numbers are little-endian, hashes are 32 raw bytes
export const HEADER_LAYOUT = [
  { name: 'version', offset: 0, size: 4 },
  { name: 'previousHash', offset: 4, size: 32 },
  { name: 'merkleRoot', offset: 36, size: 32 },
  { name: 'timestamp', offset: 68, size: 4 },
  { name: 'bits', offset: 72, size: 4 },
  { name: 'nonce', offset: 76, size: 4 }
];

function writeUint32LittleEndian(bytes, offset, value) {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

export function serializeHeader(header) {
  const bytes = new Uint8Array(80);
  writeUint32LittleEndian(bytes, 0, header.version);
  bytes.set(hexToBytes(header.previousHash), 4);
  bytes.set(hexToBytes(header.merkleRoot), 36);
  writeUint32LittleEndian(bytes, 68, header.timestamp);
  writeUint32LittleEndian(bytes, 72, header.bits);
  writeUint32LittleEndian(bytes, 76, header.nonce >>> 0);
  return bytes;
}

// BLKacademica shows the double SHA-256 in the byte order it is computed; Bitcoin displays it reversed
export function computeBlockHash(header) {
  return bytesToHex(doubleSha256(serializeHeader(header)));
}

export function describeHeaderBytes(header) {
  const bytes = serializeHeader(header);
  return HEADER_LAYOUT.map((part) => ({ ...part, hex: bytesToHex(bytes.subarray(part.offset, part.offset + part.size)) }));
}
