// Details of a freshly mined block for the event log and the narrator
export function describeMinedBlock(peerId, block) {
  const fees = block.transactions.reduce((total, transaction) => total + transaction.fee, 0);
  const coinbaseAmount = block.coinbase ? block.coinbase.amount : 0;
  return { peerId, height: block.height, hash: block.hash, attempts: block.attempts, transactionCount: block.transactions.length, fees, reward: coinbaseAmount - fees };
}
