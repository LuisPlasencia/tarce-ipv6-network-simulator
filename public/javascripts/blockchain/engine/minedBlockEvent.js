// Details of a freshly mined block for the event log and the narrator
export function describeMinedBlock(peerId, block) {
  return { peerId, height: block.height, hash: block.hash, attempts: block.attempts, transactionCount: block.transactions.length, fees: block.coinbase ? block.coinbase.amount : 0 };
}
