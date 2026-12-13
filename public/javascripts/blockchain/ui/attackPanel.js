import { tr } from '../../i18n/language.js';
import { createSelectOption } from './domHelpers.js';
import { formatPercent } from './blockchainFormat.js';

// Controls of level 6: the attacker's share and the three attacks
export class AttackPanel {
  constructor({ shareInput, shareOutput, confirmationsSelect, doubleSpendButton, selfishInput, victimSelect, eclipseButton, mitigationInput, onCommand, onMitigationChange }) {
    Object.assign(this, { shareInput, shareOutput, confirmationsSelect, doubleSpendButton, selfishInput, victimSelect, eclipseButton, mitigationInput });
    const describeShare = () => {
      const share = Number(shareInput.value) / 100;
      shareOutput.textContent = formatPercent(share);
      return share;
    };
    this.describeShare = describeShare;
    shareInput.addEventListener('input', describeShare);
    shareInput.addEventListener('change', () => onCommand({ action: 'set-attacker-share', attackerShare: describeShare() }));
    doubleSpendButton.addEventListener('click', () => onCommand({ action: 'launch-double-spend', confirmations: Number(confirmationsSelect.value) }));
    selfishInput.addEventListener('change', () => onCommand({ action: 'set-selfish', isSelfish: selfishInput.checked }));
    eclipseButton.addEventListener('click', () => onCommand({ action: 'launch-eclipse', victimPeerId: victimSelect.value }));
    mitigationInput.addEventListener('change', () => onMitigationChange(mitigationInput.checked));
  }

  reset(attackSettings, { idFromPrefixOnly }) {
    this.shareInput.value = String(Math.round((attackSettings?.attackerShare ?? 0.3) * 100));
    this.describeShare();
    this.selfishInput.checked = false;
    this.mitigationInput.checked = Boolean(idFromPrefixOnly);
    this.victimSignature = '';
  }

  render(snapshot) {
    const attack = snapshot.ledger.attack;
    if (!attack) return;
    const strategy = attack.miner.strategy;
    this.doubleSpendButton.disabled = strategy !== 'honest';
    this.selfishInput.disabled = strategy === 'double-spend';
    if (document.activeElement !== this.selfishInput) this.selfishInput.checked = strategy === 'selfish';
    this.eclipseButton.disabled = Boolean(attack.eclipse);
    const victims = snapshot.peers.filter((peer) => peer.isOnline && !peer.hostId && peer.peerId !== attack.attackerPeerId);
    const signature = victims.map((peer) => peer.peerId).join(',');
    if (signature !== this.victimSignature) {
      this.victimSignature = signature;
      const previous = this.victimSelect.value || 'ET9';
      this.victimSelect.replaceChildren(...victims.map((peer) => createSelectOption(peer.peerId, `${peer.peerId} (#${peer.chordId})`)));
      this.victimSelect.value = victims.some((peer) => peer.peerId === previous) ? previous : victims[0]?.peerId;
    }
  }
}
