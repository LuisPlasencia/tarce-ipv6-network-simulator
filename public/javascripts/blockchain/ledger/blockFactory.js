import { createHeaderHasher, bytesToHex } from '../crypto/sha256.js';
import { computeMerkleRoot } from '../crypto/merkleTree.js';
import { HEADER_VERSION, GENESIS_UNIX_TIME } from './ledgerParameters.js';
import { serializeHeader, computeBlockHash } from './blockHeader.js';
import { createCoinbase } from './transaction.js';
import { decodeCompactTarget, targetToBytes, hashMeetsTarget } from './proofOfWorkTarget.js';

const ZERO_HASH = '0'.repeat(64);

export function unixTimeAt(simulatedSeconds) {
  return GENESIS_UNIX_TIME + Math.floor(simulatedSeconds);
}

export function transactionIdsOf(block) {
  return block.coinbase ? [block.coinbase.txid, ...block.transactions.map((transaction) => transaction.txid)] : [];
}

export function createGenesisBlock(bits) {
  const header = { version: HEADER_VERSION, previousHash: ZERO_HASH, merkleRoot: ZERO_HASH, timestamp: GENESIS_UNIX_TIME, bits, nonce: 0 };
  return { hash: computeBlockHash(header), header, height: 0, coinbase: null, transactions: [], minerPeerId: null, foundAt: 0, attempts: 0 };
}

// Candidate block: coinbase first, then the chosen transactions; the nonce is still to be found
export function buildBlockTemplate({ parentEntry, transactions, minerAddress, minerPeerId, reward, bits, simulatedTime }) {
  const height = parentEntry.height + 1;
  const fees = transactions.reduce((total, transaction) => total + transaction.fee, 0);
  const coinbase = createCoinbase(height, minerAddress, reward + fees);
  const header = {
    version: HEADER_VERSION,
    previousHash: parentEntry.block.hash,
    merkleRoot: computeMerkleRoot([coinbase.txid, ...transactions.map((transaction) => transaction.txid)]),
    timestamp: Math.max(unixTimeAt(simulatedTime), parentEntry.block.header.timestamp),
    bits,
    nonce: 0
  };
  return { header, height, coinbase, transactions, minerPeerId, fees };
}

// Tries consecutive nonces from startNonce; returns the attempts made and, if one wins, the nonce and its hash
export function searchNonce(template, { startNonce = 0, maximumAttempts = Infinity, onAttempt = null } = {}) {
  const hashWithNonce = createHeaderHasher(serializeHeader(template.header));
  const targetBytes = targetToBytes(decodeCompactTarget(template.header.bits));
  for (let attempts = 1; attempts <= maximumAttempts; attempts += 1) {
    const nonce = (startNonce + attempts - 1) >>> 0;
    const hashBytes = hashWithNonce(nonce);
    if (onAttempt) {
      onAttempt(nonce, hashBytes);
    }
    if (hashMeetsTarget(hashBytes, targetBytes)) {
      return { found: true, nonce, hash: bytesToHex(hashBytes), attempts };
    }
  }
  return { found: false, attempts: maximumAttempts };
}

export function sealBlock(template, { nonce, hash, attempts, foundAt }) {
  return {
    hash,
    header: { ...template.header, nonce },
    height: template.height,
    coinbase: template.coinbase,
    transactions: template.transactions,
    minerPeerId: template.minerPeerId,
    foundAt,
    attempts
  };
}
