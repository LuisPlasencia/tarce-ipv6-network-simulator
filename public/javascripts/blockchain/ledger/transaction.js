import { sha256, doubleSha256, utf8Bytes, bytesToHex, sha256Hex } from '../crypto/sha256.js';
import { sign, verify } from '../crypto/secp256k1.js';
import { addressFromPublicKey } from './wallets.js';

export const TRANSACTION_REJECTIONS = {
  SIGNATURE: 'invalid-signature',
  NONCE_USED: 'nonce-already-used',
  FUNDS: 'insufficient-funds',
  CONFLICT: 'double-spend-conflict',
  NONCE_GAP: 'nonce-gap'
};

// What the sender signs: every field that matters, so that changing any of them breaks the signature
export function buildSigningMessage({ from, to, amount, fee, nonce }) {
  return `${from}|${to}|${amount}|${fee}|${nonce}`;
}

export function computeSigningHash(fields) {
  return sha256(utf8Bytes(buildSigningMessage(fields)));
}

function computeTransactionId(fields, signature) {
  return bytesToHex(doubleSha256(utf8Bytes(`${buildSigningMessage(fields)}|${signature.r}${signature.s}`)));
}

export function createSignedTransaction(wallet, { to, amount, fee, nonce }) {
  const fields = { from: wallet.address, to, amount, fee, nonce };
  const signingHash = computeSigningHash(fields);
  const signature = sign(signingHash, wallet.privateKey);
  return {
    ...fields,
    publicKey: wallet.publicKey,
    signature,
    signingHash: bytesToHex(signingHash),
    txid: computeTransactionId(fields, signature)
  };
}

// The amount changes after signing, as a tampering relay would do: the signature no longer matches
export function tamperTransaction(transaction, extraAmount) {
  return { ...transaction, amount: transaction.amount + extraAmount, isTampered: true };
}

// The reward is not signed by anyone: it is the first entry of the block and pays the miner
export function createCoinbase(height, minerAddress, amount) {
  return { txid: sha256Hex(`coinbase|${height}|${minerAddress}|${amount}`), to: minerAddress, amount, isCoinbase: true };
}

// Verifying ECDSA costs milliseconds; every peer would reach the same verdict, so the simulation computes it once per txid
export class SignatureVerifier {
  constructor() {
    this.verdictByKey = new Map();
    this.verificationCount = 0;
  }

  isValid(transaction) {
    const key = `${transaction.txid}|${transaction.amount}|${transaction.to}`;
    if (!this.verdictByKey.has(key)) {
      this.verificationCount += 1;
      const ownsAddress = addressFromPublicKey(transaction.publicKey) === transaction.from;
      const isValid = ownsAddress && verify(computeSigningHash(transaction), transaction.signature, transaction.publicKey);
      this.verdictByKey.set(key, isValid);
    }
    return this.verdictByKey.get(key);
  }
}
