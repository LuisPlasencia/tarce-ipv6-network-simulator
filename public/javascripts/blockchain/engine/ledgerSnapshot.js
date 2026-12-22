import { COIN_SYMBOL, BLOCK_REWARD, TARGET_BLOCK_SECONDS, RETARGET_INTERVAL_BLOCKS, MAXIMUM_BLOCK_TRANSACTIONS, GENESIS_BALANCE } from '../ledger/ledgerParameters.js';
import { decodeCompactTarget, difficultyFromTarget, targetToHex } from '../ledger/proofOfWorkTarget.js';
import { describeHeaderBytes } from '../ledger/blockHeader.js';
import { buildMerkleLevels } from '../crypto/merkleTree.js';
import { transactionIdsOf } from '../ledger/blockFactory.js';

const VISIBLE_HEIGHTS = 12;
const MAXIMUM_INTERVALS = 80;
const AVERAGE_WINDOW_BLOCKS = 10;
const SETTLED_CONFIRMATIONS = 3;

function bestTipEntry(ledger) {
  let best = ledger.blockStore.genesisEntry;
  for (const peerId of ledger.peerNetwork.onlinePeerIds) {
    const tip = ledger.ledgerPeers.get(peerId).tipEntry();
    if (tip.totalWork > best.totalWork) best = tip;
  }
  return best;
}

function averageBlockSeconds(ledger, tipEntry) {
  const blockCount = Math.min(AVERAGE_WINDOW_BLOCKS, tipEntry.height);
  if (blockCount === 0) return null;
  const start = ledger.blockStore.findAncestor(tipEntry, tipEntry.height - blockCount);
  return (tipEntry.block.header.timestamp - start.block.header.timestamp) / blockCount;
}

function describeDifficulty(ledger, tipEntry) {
  const nextBits = ledger.blockStore.nextBitsAfter(tipEntry);
  const target = decodeCompactTarget(nextBits);
  return {
    bits: nextBits,
    difficulty: difficultyFromTarget(target),
    targetHex: targetToHex(target),
    nextRetargetHeight: Math.ceil((tipEntry.height + 1) / RETARGET_INTERVAL_BLOCKS) * RETARGET_INTERVAL_BLOCKS,
    averageBlockSeconds: averageBlockSeconds(ledger, tipEntry)
  };
}

function describeMempool(ledger, peerId) {
  const terminalOf = (address) => ledger.wallets.terminalOf(address);
  return ledger.ledgerPeers.get(peerId).mempool.list()
    .sort((first, second) => first.receivedAt - second.receivedAt)
    .map(({ transaction, receivedAt }) => ({
      txid: transaction.txid,
      fromTerminalId: terminalOf(transaction.from),
      toTerminalId: terminalOf(transaction.to),
      amount: transaction.amount,
      fee: transaction.fee,
      nonce: transaction.nonce,
      receivedAt
    }));
}

function describeFocus(ledger, focusPeerId) {
  const ledgerPeer = ledger.ledgerPeers.get(focusPeerId);
  const tip = ledgerPeer.tipEntry();
  return {
    peerId: focusPeerId,
    tipHash: tip.block.hash,
    height: tip.height,
    accounts: ledger.wallets.describePublic().map(({ terminalId, address }) => {
      const account = tip.state.get(address);
      return { terminalId, address, balance: account.balance, nonce: account.nonce, pendingCount: ledgerPeer.mempool.pendingCount(address, account.nonce) };
    }),
    mempool: describeMempool(ledger, focusPeerId),
    conflicts: ledgerPeer.mempool.recentConflicts.slice(),
    mainChainHashes: [...ledgerPeer.chainView.mainChainHashes(VISIBLE_HEIGHTS + 1)]
  };
}

function collectBestChainHashes(ledger, bestTip) {
  const hashes = new Set();
  for (let cursor = bestTip; cursor; cursor = ledger.blockStore.get(cursor.parentHash)) hashes.add(cursor.block.hash);
  return hashes;
}

function blockFees(block) {
  return block.transactions.reduce((total, transaction) => total + transaction.fee, 0);
}

function describeBlocks(ledger, bestTip, focusPeerId, bestChainHashes) {
  const onlinePeers = [...ledger.peerNetwork.onlinePeerIds].map((peerId) => ledger.ledgerPeers.get(peerId));
  return ledger.blockStore.entriesFromHeight(Math.max(0, bestTip.height - VISIBLE_HEIGHTS + 1)).map((entry) => {
    const block = entry.block;
    const fees = blockFees(block);
    return {
      isMain: bestChainHashes.has(block.hash),
      fees,
      reward: block.coinbase ? block.coinbase.amount - fees : 0,
      coinbaseTerminalId: block.coinbase ? ledger.wallets.terminalOf(block.coinbase.to) : null,
      hash: block.hash,
      parentHash: entry.parentHash,
      height: entry.height,
      minerPeerId: block.minerPeerId,
      foundAt: block.foundAt,
      transactionCount: block.transactions.length,
      nonce: block.header.nonce,
      attempts: block.attempts,
      difficulty: entry.difficulty ?? null,
      holderCount: onlinePeers.filter((ledgerPeer) => ledgerPeer.chainView.knownHashes.has(block.hash)).length,
      isKnownByFocus: focusPeerId ? ledger.ledgerPeers.get(focusPeerId).chainView.knownHashes.has(block.hash) : false
    };
  });
}

function describeTransactions(ledger, focusPeerId) {
  const chainView = focusPeerId ? ledger.ledgerPeers.get(focusPeerId).chainView : null;
  return ledger.tracker.describeTransactions().map((trace) => {
    const confirmations = chainView ? Math.max(0, ...ledger.blockStore.blocksContaining(trace.txid).map((hash) => chainView.confirmationsOf(hash))) : 0;
    return {
      ...trace,
      fromTerminalId: ledger.wallets.terminalOf(trace.from),
      toTerminalId: ledger.wallets.terminalOf(trace.to),
      confirmations
    };
  });
}

// Blocks off the best chain are stale ("orphan" in everyday speech); with propagation delay τ and block time T,
// a block is found while the previous one is still travelling with probability ≈ 1 − e^(−τ/T)
function describeForks(ledger, bestTip) {
  const intervals = [];
  let cursor = bestTip;
  while (cursor && cursor.parentHash && intervals.length < MAXIMUM_INTERVALS) {
    const parent = ledger.blockStore.get(cursor.parentHash);
    intervals.push(cursor.block.foundAt - parent.block.foundAt);
    cursor = parent;
  }
  const minedBlocks = ledger.blockStore.entryByHash.size - 1;
  const meanBlockSeconds = intervals.length > 0 ? intervals.reduce((total, interval) => total + interval, 0) / intervals.length : null;
  const meanDelaySeconds = ledger.tracker.meanBlockDelaySeconds();
  return {
    minedBlocks,
    staleBlocks: Math.max(0, minedBlocks - bestTip.height),
    intervals: intervals.reverse(),
    meanBlockSeconds,
    meanDelaySeconds,
    expectedStaleShare: meanBlockSeconds && meanDelaySeconds !== null ? 1 - Math.exp(-meanDelaySeconds / meanBlockSeconds) : null,
    reorgCount: ledger.reorgCount,
    deepestReorg: ledger.deepestReorg
  };
}

function describeMining(ledger, bestTip) {
  const mining = ledger.mining.describe();
  const paymentTxid = ledger.walletService.lastSigned?.txid;
  const describeWork = (miner, describeCandidate) => {
    const candidate = miner.isActive ? describeCandidate() : null;
    return { ...miner, candidateHeight: candidate?.height ?? null, isSecret: Boolean(candidate?.isSecret), includesPayment: Boolean(paymentTxid && candidate?.txids.includes(paymentTxid)) };
  };
  const honestMiners = mining.miners.map((miner) => describeWork(miner, () => ledger.mining.describeCandidate(miner.peerId)));
  const miners = ledger.attack ? [...honestMiners, describeWork(ledger.attack.describeMiner(), () => ledger.attack.miner.describeCandidate())] : honestMiners;
  const terminalOf = (address) => ledger.wallets.terminalOf(address);
  const observed = mining.observed?.transactions
    ? { ...mining.observed, transactions: mining.observed.transactions.map((transaction) => ({ ...transaction, fromTerminalId: terminalOf(transaction.from), toTerminalId: terminalOf(transaction.to) })) }
    : mining.observed;
  return {
    ...mining,
    observed,
    observedMempool: observed ? describeMempool(ledger, observed.peerId) : null,
    miners,
    networkHashrate: miners.filter((miner) => miner.isActive).reduce((total, miner) => total + miner.hashrate, 0),
    difficulty: describeDifficulty(ledger, bestTip)
  };
}

// Who earned what on the best chain: stale blocks pay nothing, because their coinbase is not in the accepted history
function describeEarnings(ledger, bestTip, bestChainHashes) {
  const earningsByMiner = new Map();
  const earningsOf = (peerId) => {
    if (!earningsByMiner.has(peerId)) earningsByMiner.set(peerId, { peerId, blocks: 0, rewards: 0, fees: 0, staleBlocks: 0 });
    return earningsByMiner.get(peerId);
  };
  for (let cursor = bestTip; cursor && cursor.parentHash; cursor = ledger.blockStore.get(cursor.parentHash)) {
    const fees = blockFees(cursor.block);
    const earnings = earningsOf(cursor.block.minerPeerId);
    earnings.blocks += 1;
    earnings.fees += fees;
    earnings.rewards += cursor.block.coinbase.amount - fees;
  }
  for (const entry of ledger.blockStore.entryByHash.values()) {
    if (entry.parentHash && !bestChainHashes.has(entry.block.hash)) earningsOf(entry.block.minerPeerId).staleBlocks += 1;
  }
  return [...earningsByMiner.values()];
}

function describeInclusion(ledger, bestTip, bestChainHashes, txid) {
  const entries = ledger.blockStore.blocksContaining(txid).map((hash) => ledger.blockStore.get(hash)).filter(Boolean);
  const mainEntry = entries.find((entry) => bestChainHashes.has(entry.block.hash));
  return {
    staleCount: entries.filter((entry) => entry !== mainEntry).length,
    block: mainEntry
      ? { hash: mainEntry.block.hash, height: mainEntry.height, minerPeerId: mainEntry.block.minerPeerId, foundAt: mainEntry.block.foundAt, reward: mainEntry.block.coinbase.amount - blockFees(mainEntry.block), confirmations: bestTip.height - mainEntry.height + 1 }
      : null
  };
}

// The user's latest payment told as a journey: signed, handed over, in the mempools, in a block, buried under more blocks
function describePaymentJourney(ledger, bestTip, bestChainHashes) {
  const signed = ledger.walletService.lastSigned;
  if (!signed) return null;
  const trace = ledger.tracker.describeTransactions().find((candidate) => candidate.txid === signed.txid);
  if (!trace) return null;
  const onlinePeerIds = [...ledger.peerNetwork.onlinePeerIds];
  const observedTemplate = ledger.mining.describe().observed?.transactions || [];
  const balanceOf = (terminalId) => bestTip.state.get(ledger.wallets.walletOf(terminalId).address).balance;
  const toTerminalId = ledger.wallets.terminalOf(trace.to);
  const reachedCount = (reachedPeerIds) => reachedPeerIds.filter((peerId) => onlinePeerIds.includes(peerId)).length;
  const twinTrace = signed.twinTxid ? ledger.tracker.describeTransactions().find((candidate) => candidate.txid === signed.twinTxid) : null;
  return {
    txid: trace.txid,
    path: signed.path,
    tampered: signed.tampered,
    signedAt: signed.time,
    fromTerminalId: signed.terminalId,
    toTerminalId,
    amount: trace.amount,
    fee: trace.fee,
    nonce: trace.nonce,
    gatewayPeerIds: signed.gatewayPeerIds,
    httpStatus: trace.httpStatus,
    refusals: trace.refusals,
    reachedPeerCount: reachedCount(trace.reachedPeerIds),
    onlinePeerCount: onlinePeerIds.length,
    isInObservedCandidate: observedTemplate.some((transaction) => transaction.txid === trace.txid),
    observedMinerPeerId: ledger.mining.describe().observed?.peerId ?? null,
    hasMining: ledger.mining.minerByPeerId.size > 0,
    inclusion: describeInclusion(ledger, bestTip, bestChainHashes, trace.txid),
    twin: twinTrace ? { txid: twinTrace.txid, reachedPeerCount: reachedCount(twinTrace.reachedPeerIds), toTerminalId: ledger.wallets.terminalOf(twinTrace.to), inclusion: describeInclusion(ledger, bestTip, bestChainHashes, twinTrace.txid) } : null,
    settledConfirmations: SETTLED_CONFIRMATIONS,
    balances: { from: balanceOf(signed.terminalId), to: balanceOf(toTerminalId) }
  };
}

export function describeCurrentPayment(ledger) {
  if (!ledger.walletService.lastSigned) return null;
  const bestTip = bestTipEntry(ledger);
  return describePaymentJourney(ledger, bestTip, collectBestChainHashes(ledger, bestTip));
}

export function buildLedgerSnapshot(ledger) {
  const focusPeerId = ledger.focusPeerId && ledger.peerNetwork.isOnline(ledger.focusPeerId) ? ledger.focusPeerId : null;
  const bestTip = bestTipEntry(ledger);
  const bestChainHashes = collectBestChainHashes(ledger, bestTip);
  return {
    coin: COIN_SYMBOL,
    parameters: { reward: BLOCK_REWARD, targetBlockSeconds: TARGET_BLOCK_SECONDS, retargetInterval: RETARGET_INTERVAL_BLOCKS, maximumBlockTransactions: MAXIMUM_BLOCK_TRANSACTIONS, genesisBalance: GENESIS_BALANCE },
    wallets: ledger.wallets.describePublic(),
    broadcastMode: ledger.relay.mode,
    transactionsPerMinute: ledger.generator.transactionsPerMinute,
    hasMining: ledger.mining.minerByPeerId.size > 0,
    focus: focusPeerId ? describeFocus(ledger, focusPeerId) : null,
    bestHeight: bestTip.height,
    bestTipHash: bestTip.block.hash,
    blocks: describeBlocks(ledger, bestTip, focusPeerId, bestChainHashes),
    peerTips: [...ledger.peerNetwork.onlinePeerIds].map((peerId) => {
      const tip = ledger.ledgerPeers.get(peerId).tipEntry();
      return { peerId, height: tip.height, tipHash: tip.block.hash };
    }),
    transactions: describeTransactions(ledger, focusPeerId),
    blockPropagation: ledger.tracker.describeBlocks(),
    mining: describeMining(ledger, bestTip),
    lastSigned: ledger.walletService.lastSigned,
    balances: ledger.wallets.describePublic().map(({ terminalId, address }) => ({ terminalId, balance: bestTip.state.get(address).balance })),
    earnings: describeEarnings(ledger, bestTip, bestChainHashes),
    paymentJourney: describePaymentJourney(ledger, bestTip, bestChainHashes),
    forks: describeForks(ledger, bestTip),
    attack: ledger.attack ? ledger.attack.describe(bestTip) : null,
    counters: { ...ledger.tracker.counters, signatureVerifications: ledger.verifier.verificationCount }
  };
}

// Everything about one block for the detail panel: the 80 header bytes, the target, the transactions and the Merkle tree
export function describeBlockInDetail(ledger, hash) {
  const entry = ledger.blockStore.get(hash);
  if (!entry) return null;
  const block = entry.block;
  const target = decodeCompactTarget(block.header.bits);
  const terminalOf = (address) => ledger.wallets.terminalOf(address);
  const focusChain = ledger.focusPeerId ? ledger.ledgerPeers.get(ledger.focusPeerId).chainView : null;
  return {
    hash,
    height: entry.height,
    parentHash: entry.parentHash,
    header: block.header,
    headerBytes: describeHeaderBytes(block.header),
    targetHex: targetToHex(target),
    difficulty: difficultyFromTarget(target),
    attempts: block.attempts,
    minerPeerId: block.minerPeerId,
    foundAt: block.foundAt,
    coinbase: block.coinbase ? { ...block.coinbase, toTerminalId: terminalOf(block.coinbase.to) } : null,
    transactions: block.transactions.map((transaction) => ({
      txid: transaction.txid,
      fromTerminalId: terminalOf(transaction.from),
      toTerminalId: terminalOf(transaction.to),
      amount: transaction.amount,
      fee: transaction.fee,
      nonce: transaction.nonce
    })),
    merkleLevels: buildMerkleLevels(transactionIdsOf(block)),
    confirmations: focusChain ? focusChain.confirmationsOf(hash) : null,
    focusPeerId: ledger.focusPeerId
  };
}
