import { tr } from '../../i18n/language.js';
import { ObservatoryDrawerResizer } from './observatoryDrawerResizer.js';

// Puts the whole workspace (graph, side panel and observatory drawer) on the full screen
export class ImmersiveView {
  constructor({ workspaceElement, toggleButton, observatoryToggleButton }) {
    this.workspace = workspaceElement;
    this.toggleButton = toggleButton;
    this.observatoryToggleButton = observatoryToggleButton;
    this.isImmersive = false;
    const drawerElement = workspaceElement.querySelector('.observatory');
    if (drawerElement) {
      this.drawerResizer = new ObservatoryDrawerResizer({ workspaceElement, drawerElement });
    }
    toggleButton.addEventListener('click', () => this.setImmersive(!this.isImmersive));
    observatoryToggleButton.addEventListener('click', () => this.setObservatoryOpen(!this.workspace.classList.contains('is-observatory-open')));
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && this.isImmersive) {
        this.setImmersive(false);
      }
    });
    // Without the Fullscreen API (iPhone) the immersive layout still covers the window and Escape leaves it
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.isImmersive && !document.fullscreenElement) {
        this.setImmersive(false);
      }
    });
  }

  setImmersive(isImmersive) {
    this.isImmersive = isImmersive;
    this.workspace.classList.toggle('is-immersive', isImmersive);
    document.body.classList.toggle('has-immersive-lab', isImmersive);
    this.toggleButton.setAttribute('aria-pressed', String(isImmersive));
    this.toggleButton.textContent = isImmersive ? tr('Salir de pantalla completa', 'Exit full screen') : tr('Pantalla completa', 'Full screen');
    this.observatoryToggleButton.hidden = !isImmersive;
    if (isImmersive && this.workspace.requestFullscreen && !document.fullscreenElement) {
      this.workspace.requestFullscreen().catch(() => {});
    } else if (!isImmersive && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (!isImmersive) {
      this.setObservatoryOpen(false);
    }
  }

  setObservatoryOpen(isOpen) {
    this.workspace.classList.toggle('is-observatory-open', isOpen);
    this.observatoryToggleButton.setAttribute('aria-expanded', String(isOpen));
    this.observatoryToggleButton.textContent = isOpen ? tr('Ocultar observatorio', 'Hide observatory') : tr('Mostrar observatorio', 'Show observatory');
  }
}

// When the graph scrolls out of view, the live stage itself moves to a small window in a corner
export class FloatingStage {
  constructor({ slotElement, stageElement, returnButton, closeButton, isAllowed }) {
    this.slot = slotElement;
    this.stage = stageElement;
    this.returnButton = returnButton;
    this.closeButton = closeButton;
    this.isAllowed = isAllowed;
    this.isFloating = false;
    this.isDismissed = false;
    returnButton.addEventListener('click', () => this.slot.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    closeButton.addEventListener('click', () => {
      this.isDismissed = true;
      this.setFloating(false);
    });
    new IntersectionObserver((entries) => this.handleIntersection(entries[0])).observe(slotElement);
  }

  handleIntersection(entry) {
    const hasScrolledPast = !entry.isIntersecting && entry.boundingClientRect.bottom < 0;
    if (!hasScrolledPast) {
      this.isDismissed = false;
    }
    this.setFloating(hasScrolledPast && !this.isDismissed && this.isAllowed());
  }

  setFloating(isFloating) {
    if (isFloating === this.isFloating) {
      return;
    }
    this.isFloating = isFloating;
    // The slot keeps the stage height so the page does not jump when the stage leaves it
    this.slot.style.minHeight = isFloating ? `${this.slot.offsetHeight}px` : '';
    this.stage.classList.toggle('is-floating', isFloating);
    this.returnButton.hidden = !isFloating;
    this.closeButton.hidden = !isFloating;
  }
}

// Freezing stops the simulation and the packets in flight where they are, so they can be inspected
export class FreezeControl {
  constructor({ button, banner, onFreezeChange }) {
    this.button = button;
    this.banner = banner;
    this.onFreezeChange = onFreezeChange;
    this.isFrozen = false;
    button.addEventListener('click', () => this.setFrozen(!this.isFrozen));
  }

  setFrozen(isFrozen) {
    if (isFrozen === this.isFrozen) {
      return;
    }
    this.isFrozen = isFrozen;
    this.button.setAttribute('aria-pressed', String(isFrozen));
    this.button.textContent = isFrozen ? tr('Descongelar', 'Unfreeze') : tr('Congelar', 'Freeze');
    this.banner.hidden = !isFrozen;
    this.onFreezeChange(isFrozen);
  }
}
