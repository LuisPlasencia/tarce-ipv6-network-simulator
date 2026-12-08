import { helpMode } from '../../help/helpMode.js';
import { describeLabPod } from './labElementHelp.js';

// With "Mostrar ayuda" on, explains the container under the pointer (they are drawn on a canvas, not in the DOM)
export function attachContainerHelpHover({ stageElement, containerOverlay }) {
  let shownPodKey = null;
  stageElement.addEventListener('pointermove', (event) => {
    if (!helpMode.isEnabled) {
      return;
    }
    const podHit = containerOverlay.findPodAt(event.clientX, event.clientY);
    const podKey = podHit ? podHit.id || podHit.cloudPodId : null;
    if (podKey === shownPodKey) {
      return;
    }
    shownPodKey = podKey;
    const content = podHit ? describeLabPod(podHit) : null;
    if (content) {
      helpMode.showHelp(content, { x: event.clientX, y: event.clientY });
    } else {
      helpMode.hideHelp();
    }
  });
  stageElement.addEventListener('pointerleave', () => {
    shownPodKey = null;
    helpMode.hideHelp();
  });
}
