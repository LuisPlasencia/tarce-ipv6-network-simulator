import { sha256, concatBytes } from './sha256.js';

const BLOCK_BYTES = 64;

// HMAC (RFC 2104) over SHA-256; RFC 6979 uses it to derive the signature nonce deterministically
export function hmacSha256(keyBytes, messageBytes) {
  const blockSizedKey = new Uint8Array(BLOCK_BYTES);
  blockSizedKey.set(keyBytes.length > BLOCK_BYTES ? sha256(keyBytes) : keyBytes);
  const innerPad = blockSizedKey.map((byte) => byte ^ 0x36);
  const outerPad = blockSizedKey.map((byte) => byte ^ 0x5c);
  return sha256(concatBytes(outerPad, sha256(concatBytes(innerPad, messageBytes))));
}
