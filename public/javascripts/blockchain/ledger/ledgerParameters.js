// Consensus rules of BLKacademica, shared by every peer
export const COIN_SYMBOL = 'TRC';
export const GENESIS_BALANCE = 1000;
export const BLOCK_REWARD = 50;
export const TARGET_BLOCK_SECONDS = 10;
export const RETARGET_INTERVAL_BLOCKS = 10;
export const MAXIMUM_RETARGET_FACTOR = 4;
export const MAXIMUM_BLOCK_TRANSACTIONS = 8;
export const HEADER_VERSION = 1;
// Header timestamps are Unix seconds: the simulation starts on 1 January 2026
export const GENESIS_UNIX_TIME = 1767225600;
export const INITIAL_NETWORK_HASHRATE = 6000;
export const INITIAL_DIFFICULTY = INITIAL_NETWORK_HASHRATE * TARGET_BLOCK_SECONDS;
