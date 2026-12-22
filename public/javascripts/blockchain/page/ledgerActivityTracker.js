export const BALANCE_CHANGE_REASONS = { REWARD: 'reward', RECEIVED: 'received', PAID: 'paid', REWARD_LOST: 'reward-lost' };

// Compares each snapshot with the previous one to tell what just happened on the graph: which peers adopted a
// new tip, which miners got a block into the best chain, and whose balance moved and why
export class LedgerActivityTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.balanceByTerminalId = null;
    this.tipHeightByPeerId = new Map();
    this.mainBlockByHash = new Map();
  }

  update(ledger) {
    const currentMainBlocks = new Map(ledger.blocks.filter((block) => block.isMain && block.height > 0).map((block) => [block.hash, block]));
    const lowestVisibleHeight = Math.min(...ledger.blocks.map((block) => block.height));
    const joinedMain = [...currentMainBlocks.values()].filter((block) => !this.mainBlockByHash.has(block.hash));
    const leftMain = [...this.mainBlockByHash.values()].filter((block) => !currentMainBlocks.has(block.hash) && block.height >= lowestVisibleHeight);

    const adoptedPeerIds = [];
    for (const tip of ledger.peerTips) {
      const previousHeight = this.tipHeightByPeerId.get(tip.peerId);
      if (previousHeight !== undefined && tip.height > previousHeight) adoptedPeerIds.push(tip.peerId);
      this.tipHeightByPeerId.set(tip.peerId, tip.height);
    }

    const rewardedTerminalIds = new Set(joinedMain.map((block) => block.coinbaseTerminalId));
    const rewardLostTerminalIds = new Set(leftMain.map((block) => block.coinbaseTerminalId));
    const balanceChanges = [];
    const isFirstSnapshot = this.balanceByTerminalId === null;
    const nextBalances = new Map(ledger.balances.map(({ terminalId, balance }) => [terminalId, balance]));
    if (!isFirstSnapshot) {
      for (const [terminalId, balance] of nextBalances) {
        const delta = balance - (this.balanceByTerminalId.get(terminalId) ?? balance);
        if (delta === 0) continue;
        let reason = delta > 0 ? BALANCE_CHANGE_REASONS.RECEIVED : BALANCE_CHANGE_REASONS.PAID;
        if (delta > 0 && rewardedTerminalIds.has(terminalId)) reason = BALANCE_CHANGE_REASONS.REWARD;
        if (delta < 0 && rewardLostTerminalIds.has(terminalId)) reason = BALANCE_CHANGE_REASONS.REWARD_LOST;
        balanceChanges.push({ terminalId, delta, reason });
      }
    }
    this.balanceByTerminalId = nextBalances;
    this.mainBlockByHash = currentMainBlocks;
    return {
      adoptedPeerIds: isFirstSnapshot ? [] : adoptedPeerIds,
      minerPeerIds: isFirstSnapshot ? [] : joinedMain.map((block) => block.minerPeerId),
      chainedBlocks: isFirstSnapshot ? [] : joinedMain,
      balanceChanges
    };
  }
}
