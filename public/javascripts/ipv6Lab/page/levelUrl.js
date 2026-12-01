import { LEVEL_BY_ID, DEFAULT_LEVEL_ID, findLevelByNumber } from '../levels/labLevels.js';

const LEVEL_PARAMETER = 'nivel';

// The level lives in the address (?nivel=3) so that a link opens the same lesson
export function readLevelFromUrl() {
  const levelNumber = Number(new URLSearchParams(window.location.search).get(LEVEL_PARAMETER));
  return findLevelByNumber(levelNumber) || LEVEL_BY_ID[DEFAULT_LEVEL_ID];
}

export function writeLevelToUrl(level) {
  const url = new URL(window.location.href);
  url.searchParams.set(LEVEL_PARAMETER, String(level.number));
  window.history.replaceState(null, '', url);
}
