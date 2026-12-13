import { computeMerkleRoot } from '../crypto/merkleTree.js';
import { BLOCK_REWARD, MAXIMUM_BLOCK_TRANSACTIONS } from './ledgerParameters.js';
import { computeBlockHash, serializeHeader } from './blockHeader.js';
import { doubleSha256 } from '../crypto/sha256.js';
import { decodeCompactTarget, difficultyFromTarget, hashMeetsTarget, targetToBytes } from './proofOfWorkTarget.js';
import { computeNextBits } from './difficultyAdjustment.js';
import { transactionIdsOf } from './blockFactory.js';
import { AccountState } from './accountState.js';

export const BLOCK_REJECTIONS = {
  HASH: 'wrong-hash',
  PROOF_OF_WORK: 'hash-above-target',
  BITS: 'wrong-difficulty',
  MERKLE: 'wrong-merkle-root',
  TRANSACTION: 'invalid-transaction',
  REWARD: 'wrong-reward',
  SIZE: 'too-many-transactions'
};

// Every valid block ever mined, with the state it leads to. Validity only depends on the block and its ancestors,
// so all peers would compute the same entry: the simulation validates each block once and peers share the result
export class BlockStore {
  constructor({ genesisBlock, genesisState, signatureVerifier }) {
    this.signatureVerifier = signatureVerifier;
    this.entryByHash = new Map();
    this.rejectionByHash = new Map();
    this.blockHashesByTxid = new Map();
    this.genesisEntry = { block: genesisBlock, height: 0, totalWork: 0, state: genesisState, parentHash: null };
    this.entryByHash.set(genesisBlock.hash, this.genesisEntry);
  }

  get(hash) {
    return this.entryByHash.get(hash) || null;
  }

  blocksContaining(txid) {
    return this.blockHashesByTxid.get(txid) || [];
  }

  entriesFromHeight(minimumHeight) {
    return [...this.entryByHash.values()].filter((entry) => entry.height >= minimumHeight);
  }

  findAncestor(entry, height) {
    let current = entry;
    while (current && current.height > height) {
      current = this.get(current.parentHash);
    }
    return current;
  }

  nextBitsAfter(parentEntry) {
    return computeNextBits(parentEntry, (entry, height) => this.findAncestor(entry, height));
  }

  // Returns { entry } for a valid block or { rejection } with the first rule it breaks; the parent must be stored
  validate(block) {
    if (computeBlockHash(block.header) !== block.hash) return { rejection: { rule: BLOCK_REJECTIONS.HASH } };
    if (this.entryByHash.has(block.hash)) return { entry: this.entryByHash.get(block.hash) };
    if (this.rejectionByHash.has(block.hash)) return { rejection: this.rejectionByHash.get(block.hash) };
    const parentEntry = this.get(block.header.previousHash);
    const rejection = this.findRejection(block, parentEntry);
    if (rejection) {
      this.rejectionByHash.set(block.hash, rejection);
      return { rejection };
    }
    const state = parentEntry.state.clone();
    block.transactions.forEach((transaction) => state.apply(transaction));
    state.credit(block.coinbase.to, block.coinbase.amount);
    const difficulty = difficultyFromTarget(decodeCompactTarget(block.header.bits));
    const entry = { block, height: parentEntry.height + 1, totalWork: parentEntry.totalWork + difficulty, state, parentHash: parentEntry.block.hash, difficulty };
    this.entryByHash.set(block.hash, entry);
    for (const transaction of block.transactions) {
      const hashes = this.blockHashesByTxid.get(transaction.txid) || [];
      hashes.push(block.hash);
      this.blockHashesByTxid.set(transaction.txid, hashes);
    }
    return { entry };
  }

  findRejection(block, parentEntry) {
    if (!hashMeetsTarget(doubleSha256(serializeHeader(block.header)), targetToBytes(decodeCompactTarget(block.header.bits)))) return { rule: BLOCK_REJECTIONS.PROOF_OF_WORK };
    if (block.header.bits !== this.nextBitsAfter(parentEntry)) return { rule: BLOCK_REJECTIONS.BITS };
    if (block.transactions.length > MAXIMUM_BLOCK_TRANSACTIONS) return { rule: BLOCK_REJECTIONS.SIZE };
    if (computeMerkleRoot(transactionIdsOf(block)) !== block.header.merkleRoot) return { rule: BLOCK_REJECTIONS.MERKLE };
    const state = parentEntry.state.clone();
    let fees = 0;
    for (const transaction of block.transactions) {
      const reason = this.signatureVerifier.isValid(transaction) ? state.check(transaction) : 'invalid-signature';
      if (reason) return { rule: BLOCK_REJECTIONS.TRANSACTION, txid: transaction.txid, reason };
      state.apply(transaction);
      fees += transaction.fee;
    }
    if (block.coinbase.amount !== BLOCK_REWARD + fees) return { rule: BLOCK_REJECTIONS.REWARD };
    return null;
  }

  static createGenesisState(addresses, balance) {
    return AccountState.genesis(addresses, balance);
  }
}
