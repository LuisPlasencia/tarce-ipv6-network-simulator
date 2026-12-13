import { BLOCKCHAIN_LEVELS, findBlockchainLevelByNumber } from '../levels/blockchainLevels.js';

const LEVEL_PARAMETER = 'nivel';

export function readBlockchainLevelFromUrl() {
  const levelNumber = Number(new URLSearchParams(window.location.search).get(LEVEL_PARAMETER));
  return findBlockchainLevelByNumber(levelNumber) || BLOCKCHAIN_LEVELS[0];
}

export function writeBlockchainLevelToUrl(level) {
  const url = new URL(window.location.href);
  url.searchParams.set(LEVEL_PARAMETER, String(level.number));
  window.history.replaceState(null, '', url);
}
