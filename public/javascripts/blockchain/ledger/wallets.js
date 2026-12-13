import { sha256, sha256Hex, bytesToHex, hexToBytes } from '../crypto/sha256.js';
import { derivePublicKey, CURVE_ORDER } from '../crypto/secp256k1.js';

const ADDRESS_HEX_LENGTH = 40;

// Account address: the first 20 bytes of SHA-256 of the compressed public key
export function addressFromPublicKey(publicKeyHex) {
  return bytesToHex(sha256(hexToBytes(publicKeyHex))).slice(0, ADDRESS_HEX_LENGTH);
}

// Keys come from the level seed so that an experiment can be repeated; a real wallet uses a random secret
function derivePrivateKey(seed, terminalId) {
  for (let attempt = 0; ; attempt += 1) {
    const candidate = BigInt(`0x${sha256Hex(`BLKacademica|${seed}|${terminalId}|${attempt}`)}`);
    if (candidate > 0n && candidate < CURVE_ORDER) {
      return candidate.toString(16).padStart(64, '0');
    }
  }
}

// One BLKacademica wallet per end terminal, whether or not it runs a peer
export class WalletDirectory {
  constructor(terminalIds, seed) {
    this.walletByTerminalId = new Map();
    this.terminalIdByAddress = new Map();
    for (const terminalId of terminalIds) {
      const privateKey = derivePrivateKey(seed, terminalId);
      const publicKey = derivePublicKey(privateKey);
      const address = addressFromPublicKey(publicKey);
      this.walletByTerminalId.set(terminalId, { terminalId, privateKey, publicKey, address });
      this.terminalIdByAddress.set(address, terminalId);
    }
  }

  walletOf(terminalId) {
    return this.walletByTerminalId.get(terminalId);
  }

  terminalOf(address) {
    return this.terminalIdByAddress.get(address) || null;
  }

  addresses() {
    return [...this.terminalIdByAddress.keys()];
  }

  describePublic() {
    return [...this.walletByTerminalId.values()].map(({ terminalId, publicKey, address }) => ({ terminalId, publicKey, address }));
  }
}
