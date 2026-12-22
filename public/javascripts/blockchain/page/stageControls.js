import { ImmersiveView, FloatingStage, FreezeControl } from '../../ipv6Lab/ui/stageViewModes.js';
import { PacketInspector } from '../../ipv6Lab/ui/packetInspector.js';
import { StagePacketInspection } from '../../ipv6Lab/page/stagePacketInspection.js';
import { describeMessageHit } from './messageHitDescription.js';

const STAGE_VIEWS = ['graph', 'both', 'ring'];

// Network only (from the ledger levels on, with the block being built beside it), ring only or both side by side
export class StageViewSwitch {
  constructor({ stageElement, buttons }) {
    this.stageElement = stageElement;
    this.buttons = buttons;
    for (const button of buttons) {
      button.addEventListener('click', () => this.setView(button.dataset.stageView));
    }
  }

  setView(view) {
    for (const name of STAGE_VIEWS) {
      this.stageElement.classList.toggle(`view-${name}`, name === view);
    }
    for (const button of this.buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.stageView === view));
    }
  }
}

// The lab's stage tools on the blockchain page: full screen, a floating thumbnail when scrolling, and freezing
// the messages in flight to inspect them
export class BlockchainStageControls {
  constructor({ elements, packetRenderer, onFreezeChange, onShowMessage, onInspect }) {
    this.packetRenderer = packetRenderer;
    this.viewSwitch = new StageViewSwitch({ stageElement: elements.stage, buttons: elements.viewButtons });
    this.freezeControl = new FreezeControl({
      button: elements.freezeButton,
      banner: elements.freezeBanner,
      onFreezeChange: (isFrozen) => {
        packetRenderer.setFrozen(isFrozen);
        if (!isFrozen) this.packetInspection.reset();
        onFreezeChange(isFrozen);
      }
    });
    this.packetInspector = new PacketInspector({
      tooltipElement: elements.packetTooltip,
      cardElement: elements.packetCard,
      onShowHeaders: (description) => onShowMessage(description.messageId),
      onClose: () => packetRenderer.setSelectedTransmission(null)
    });
    this.packetInspection = new StagePacketInspection({
      stageElement: elements.graph,
      packetRenderer,
      packetInspector: this.packetInspector,
      freezeControl: this.freezeControl,
      describeHit: (hit) => {
        onInspect();
        return describeMessageHit(hit);
      }
    });
    this.immersiveView = new ImmersiveView({
      workspaceElement: elements.workspace,
      toggleButton: elements.fullscreenButton,
      observatoryToggleButton: elements.observatoryToggle
    });
    new FloatingStage({
      slotElement: elements.stageSlot,
      stageElement: elements.stage,
      returnButton: elements.floatingReturnButton,
      closeButton: elements.floatingCloseButton,
      isAllowed: () => !this.immersiveView.isImmersive
    });
  }

  get isFrozen() {
    return this.freezeControl.isFrozen;
  }

  setFrozen(isFrozen) {
    this.freezeControl.setFrozen(isFrozen);
  }
}
