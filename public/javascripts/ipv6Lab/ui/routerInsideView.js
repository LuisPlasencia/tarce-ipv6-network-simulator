import { MICROSERVICES, POD_STATES, POD_STATE_LABELS } from '../catalog/microserviceCatalog.js';
import { createElement } from './domElements.js';
import { tr } from '../../i18n/language.js';

const RESERVING_STATES = new Set([POD_STATES.PULLING, POD_STATES.STARTING, POD_STATES.RUNNING, POD_STATES.CRASHED]);

function createResourceBar(label, { capacity, used, unit, pods, readAmount }) {
  const row = createElement('div', 'resource-row');
  const track = createElement('span', 'resource-track');
  for (const pod of pods.filter((candidate) => RESERVING_STATES.has(candidate.state))) {
    const segment = createElement('span', 'resource-segment');
    segment.style.width = `${(100 * readAmount(pod)) / capacity}%`;
    segment.style.backgroundColor = MICROSERVICES[pod.imageId].color;
    segment.title = `${pod.id}: ${readAmount(pod)} ${unit}`;
    track.appendChild(segment);
  }
  row.append(createElement('span', 'resource-name', label), track, createElement('span', 'resource-amount', tr(`${capacity - used} ${unit} libres`, `${capacity - used} ${unit} free`)));
  return row;
}

// A router seen as a Kubernetes node: who has reserved its CPU and memory, and how each pod is doing
export class RouterInsideView {
  constructor(containerElement, { onCrashRequested }) {
    this.container = containerElement;
    this.title = createElement('h2', 'builder-title');
    this.resources = createElement('div', 'resource-rows');
    this.podList = createElement('ul', 'inside-pods');
    this.podList.addEventListener('click', (event) => {
      const podId = event.target.closest('.crash-button')?.dataset.podId;
      if (podId) {
        onCrashRequested(podId);
      }
    });
    this.hint = createElement('p', 'panel-hint', tr('Pulsa otro router del grafo para mirar dentro de él.', 'Tap another router of the graph to look inside it.'));
    this.container.replaceChildren(this.title, this.resources, this.podList, this.hint);
    this.podSignature = null;
  }

  render(node, { followedPodId = null, canCrash = false } = {}) {
    this.container.hidden = !node;
    if (!node) {
      return;
    }
    this.title.textContent = tr(`Por dentro de ${node.label}`, `Inside ${node.label}`);
    this.resources.replaceChildren(
      createResourceBar('CPU', { capacity: node.cpuCapacity, used: node.cpuUsed, unit: 'm', pods: node.pods, readAmount: (pod) => pod.cpuMillicores }),
      createResourceBar(tr('Memoria', 'Memory'), { capacity: node.memoryCapacity, used: node.memoryUsed, unit: 'MiB', pods: node.pods, readAmount: (pod) => pod.memoryMiB })
    );
    // Rebuilt only when something changes, so that a button is not replaced while it is being pressed
    const podSignature = JSON.stringify([node.id, followedPodId, canCrash, node.pods.map((pod) => [pod.id, pod.state, pod.restartCount])]);
    if (podSignature !== this.podSignature) {
      this.podSignature = podSignature;
      this.podList.replaceChildren(...node.pods.map((pod) => this.createPodRow(pod, pod.id === followedPodId, canCrash)));
    }
  }

  createPodRow(pod, isFollowed, canCrash) {
    const image = MICROSERVICES[pod.imageId];
    const row = createElement('li', `inside-pod is-${pod.state}${isFollowed ? ' is-followed' : ''}`);
    row.style.setProperty('--image-color', image.color);
    const restarts = pod.restartCount > 0 ? tr(` · reinicios: ${pod.restartCount}`, ` · restarts: ${pod.restartCount}`) : '';
    row.append(createElement('span', 'inside-pod-chip', image.shortLabel), createElement('span', 'inside-pod-name', image.label), createElement('span', 'inside-pod-state', `${POD_STATE_LABELS[pod.state]}${restarts}`));
    if (canCrash && pod.state === POD_STATES.RUNNING && !image.isSystemImage) {
      const crashButton = createElement('button', 'crash-button', tr('Tirarlo', 'Crash it'));
      crashButton.type = 'button';
      crashButton.dataset.podId = pod.id;
      crashButton.title = tr('Provoca un fallo en el contenedor para ver cómo Kubernetes lo recupera', 'Makes the container fail, to see how Kubernetes recovers it');
      row.appendChild(crashButton);
    }
    return row;
  }
}
