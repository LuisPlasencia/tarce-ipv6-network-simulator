export const NODE_ROLES = { MINER: 'miner', FULL_NODE: 'full-node', LIGHT_CLIENT: 'light-client', CRASHED: 'crashed' };

// What each terminal does for the blockchain: miners propose blocks, full nodes check and keep every block and
// pass it on, light clients only hold a wallet and hand their payments to a peer over HTTP/3. A terminal that
// failed is switched off and does nothing
export function describeNodeRoles(snapshot) {
  const ledger = snapshot.ledger;
  const roleByTerminalId = new Map();
  if (!ledger) return roleByTerminalId;
  const activeMinerIds = new Set(ledger.mining.miners.filter((miner) => miner.isActive).map((miner) => miner.peerId));
  const onlinePeerIds = new Set(snapshot.peers.filter((peer) => peer.isOnline && !peer.hostId).map((peer) => peer.peerId));
  const crashedPeerIds = new Set(snapshot.peers.filter((peer) => peer.isCrashed).map((peer) => peer.peerId));
  const tipHeightByPeerId = new Map(ledger.peerTips.map((tip) => [tip.peerId, tip.height]));
  for (const { terminalId, balance } of ledger.balances) {
    const isPeer = onlinePeerIds.has(terminalId);
    let role = NODE_ROLES.LIGHT_CLIENT;
    if (crashedPeerIds.has(terminalId)) role = NODE_ROLES.CRASHED;
    if (isPeer) role = activeMinerIds.has(terminalId) ? NODE_ROLES.MINER : NODE_ROLES.FULL_NODE;
    const tipHeight = isPeer ? tipHeightByPeerId.get(terminalId) ?? null : null;
    roleByTerminalId.set(terminalId, {
      role,
      balance,
      tipHeight,
      isBehind: tipHeight !== null && tipHeight < ledger.bestHeight
    });
  }
  return roleByTerminalId;
}
