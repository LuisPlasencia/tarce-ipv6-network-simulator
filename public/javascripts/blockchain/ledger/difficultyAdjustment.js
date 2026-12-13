import { TARGET_BLOCK_SECONDS, RETARGET_INTERVAL_BLOCKS, MAXIMUM_RETARGET_FACTOR } from './ledgerParameters.js';
import { decodeCompactTarget, encodeCompactTarget } from './proofOfWorkTarget.js';

// Every RETARGET_INTERVAL_BLOCKS the target is scaled by (real time of the last window) / (expected time), within ×4
export function computeNextBits(parentEntry, findAncestor) {
  const nextHeight = parentEntry.height + 1;
  if (nextHeight % RETARGET_INTERVAL_BLOCKS !== 0) {
    return parentEntry.block.header.bits;
  }
  const windowStart = findAncestor(parentEntry, nextHeight - RETARGET_INTERVAL_BLOCKS);
  const expectedSeconds = RETARGET_INTERVAL_BLOCKS * TARGET_BLOCK_SECONDS;
  const actualSeconds = parentEntry.block.header.timestamp - windowStart.block.header.timestamp;
  const boundedSeconds = Math.min(expectedSeconds * MAXIMUM_RETARGET_FACTOR, Math.max(expectedSeconds / MAXIMUM_RETARGET_FACTOR, actualSeconds));
  const previousTarget = decodeCompactTarget(parentEntry.block.header.bits);
  const nextTarget = (previousTarget * BigInt(Math.round(boundedSeconds * 1000))) / BigInt(expectedSeconds * 1000);
  return encodeCompactTarget(nextTarget);
}

export function isRetargetHeight(height) {
  return height > 0 && height % RETARGET_INTERVAL_BLOCKS === 0;
}
