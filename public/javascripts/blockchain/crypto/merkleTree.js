import { doubleSha256, hexToBytes, bytesToHex, concatBytes } from './sha256.js';

const EMPTY_ROOT = '0'.repeat(64);

function hashPair(leftHex, rightHex) {
  return bytesToHex(doubleSha256(concatBytes(hexToBytes(leftHex), hexToBytes(rightHex))));
}

// Levels of the tree from the transaction ids up to the root; an odd last node is paired with itself, as in Bitcoin
export function buildMerkleLevels(transactionIds) {
  if (transactionIds.length === 0) {
    return [[EMPTY_ROOT]];
  }
  const levels = [transactionIds.slice()];
  while (levels[levels.length - 1].length > 1) {
    const current = levels[levels.length - 1];
    const next = [];
    for (let index = 0; index < current.length; index += 2) {
      next.push(hashPair(current[index], current[index + 1] ?? current[index]));
    }
    levels.push(next);
  }
  return levels;
}

export function computeMerkleRoot(transactionIds) {
  const levels = buildMerkleLevels(transactionIds);
  return levels[levels.length - 1][0];
}

// The sibling hashes a light client needs to check that one transaction is in the block: O(log n) of them
export function buildMerkleProof(transactionIds, transactionIndex) {
  const proof = [];
  let index = transactionIndex;
  for (const level of buildMerkleLevels(transactionIds).slice(0, -1)) {
    const isRightChild = index % 2 === 1;
    const siblingIndex = isRightChild ? index - 1 : index + 1;
    proof.push({ hash: level[siblingIndex] ?? level[index], isLeft: isRightChild });
    index = Math.floor(index / 2);
  }
  return proof;
}

export function verifyMerkleProof(transactionId, proof, merkleRoot) {
  let hash = transactionId;
  for (const step of proof) {
    hash = step.isLeft ? hashPair(step.hash, hash) : hashPair(hash, step.hash);
  }
  return hash === merkleRoot;
}
