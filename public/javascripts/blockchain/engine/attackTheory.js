function factorial(value) {
  let result = 1;
  for (let factor = 2; factor <= value; factor += 1) result *= factor;
  return result;
}

// Nakamoto (2008), section 11: probability that an attacker with share q of the hash rate ever catches up
// from z blocks behind, the merchant having waited for z confirmations
export function computeCatchUpProbability(attackerShare, confirmations) {
  const honestShare = 1 - attackerShare;
  if (attackerShare >= honestShare) return 1;
  const expectedAttackerBlocks = confirmations * (attackerShare / honestShare);
  let probability = 1;
  for (let attackerBlocks = 0; attackerBlocks <= confirmations; attackerBlocks += 1) {
    const poisson = (expectedAttackerBlocks ** attackerBlocks) * Math.exp(-expectedAttackerBlocks) / factorial(attackerBlocks);
    probability -= poisson * (1 - (attackerShare / honestShare) ** (confirmations - attackerBlocks));
  }
  return Math.max(0, probability);
}

// Eyal and Sirer (2014): selfish mining pays off above this share; gamma is the part of the honest hash rate
// that mines on the attacker's block when there is a tie
export function computeSelfishThreshold(gamma) {
  return (1 - gamma) / (3 - 2 * gamma);
}

// Expected share of main-chain blocks for a selfish miner (Eyal and Sirer, equation 8)
export function computeSelfishRevenueShare(alpha, gamma) {
  const numerator = alpha * (1 - alpha) ** 2 * (4 * alpha + gamma * (1 - 2 * alpha)) - alpha ** 3;
  const denominator = 1 - alpha * (1 + (2 - alpha) * alpha);
  return numerator / denominator;
}
