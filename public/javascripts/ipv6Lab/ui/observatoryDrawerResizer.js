import { tr } from '../../i18n/language.js';

const MINIMUM_DRAWER_HEIGHT_PX = 160;
const SPACE_KEPT_ABOVE_DRAWER_PX = 140;
const KEYBOARD_STEP_PX = 40;

// In full screen, the top edge of the observatory drawer can be dragged (or moved with the arrow keys) to resize it.
// The height lives in the --observatory-height variable of the workspace, which the toggle button and the
// space reserved under the stage also read
export class ObservatoryDrawerResizer {
  constructor({ workspaceElement, drawerElement }) {
    this.workspace = workspaceElement;
    this.handle = document.createElement('button');
    this.handle.type = 'button';
    this.handle.className = 'observatory-resize-handle';
    this.handle.setAttribute('aria-label', tr('Cambiar la altura del observatorio', 'Resize the observatory'));
    this.handle.title = tr('Arrastra para cambiar la altura', 'Drag to change the height');
    drawerElement.prepend(this.handle);

    this.handle.addEventListener('pointerdown', (event) => this.startDrag(event));
    this.handle.addEventListener('keydown', (event) => this.handleKey(event));
  }

  currentHeight() {
    return this.workspace.querySelector('.observatory')?.getBoundingClientRect().height || window.innerHeight * 0.48;
  }

  setHeight(heightPx) {
    const maximumHeight = Math.max(MINIMUM_DRAWER_HEIGHT_PX, window.innerHeight - SPACE_KEPT_ABOVE_DRAWER_PX);
    const clampedHeight = Math.min(maximumHeight, Math.max(MINIMUM_DRAWER_HEIGHT_PX, heightPx));
    this.workspace.style.setProperty('--observatory-height', `${Math.round(clampedHeight)}px`);
  }

  startDrag(event) {
    event.preventDefault();
    this.handle.setPointerCapture(event.pointerId);
    this.workspace.classList.add('is-resizing-observatory');
    const startY = event.clientY;
    const startHeight = this.currentHeight();
    const onMove = (moveEvent) => this.setHeight(startHeight + (startY - moveEvent.clientY));
    const onEnd = () => {
      this.workspace.classList.remove('is-resizing-observatory');
      this.handle.removeEventListener('pointermove', onMove);
      this.handle.removeEventListener('pointerup', onEnd);
      this.handle.removeEventListener('pointercancel', onEnd);
    };
    this.handle.addEventListener('pointermove', onMove);
    this.handle.addEventListener('pointerup', onEnd);
    this.handle.addEventListener('pointercancel', onEnd);
  }

  handleKey(event) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    this.setHeight(this.currentHeight() + (event.key === 'ArrowUp' ? KEYBOARD_STEP_PX : -KEYBOARD_STEP_PX));
  }
}
