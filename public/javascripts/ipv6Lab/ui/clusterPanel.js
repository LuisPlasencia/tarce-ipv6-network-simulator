import { MICROSERVICES, POD_STATE_LABELS, DEPLOYMENT_ORIGIN_LABELS } from '../catalog/microserviceCatalog.js';
import { tr } from '../../i18n/language.js';

function createUsageBar(label, used, capacity, unit) {
  const wrapper = document.createElement('div');
  wrapper.className = 'usage-bar';
  const ratio = capacity > 0 ? Math.min(1, used / capacity) : 0;
  wrapper.innerHTML = '<span class="usage-bar-label"></span><span class="usage-bar-track"><span class="usage-bar-fill"></span></span>';
  wrapper.querySelector('.usage-bar-label').textContent = `${label} ${used}/${capacity} ${unit}`;
  const fill = wrapper.querySelector('.usage-bar-fill');
  fill.style.width = `${ratio * 100}%`;
  fill.classList.toggle('is-high', ratio > 0.8);
  return wrapper;
}

function createPodChip(color, text, title, state) {
  const chip = document.createElement('span');
  chip.className = `pod-chip pod-${state}`;
  chip.style.setProperty('--pod-color', color);
  chip.textContent = text;
  chip.title = title;
  return chip;
}

// Kubernetes view: worker routers with their containers, management pods in the cloud, image catalogue and events
export class ClusterPanel {
  constructor({ nodesContainer, cloudContainer, catalogContainer, eventsList, deploymentsBody }) {
    this.nodesContainer = nodesContainer;
    this.cloudContainer = cloudContainer;
    this.eventsList = eventsList;
    this.deploymentsBody = deploymentsBody;
    this.renderCatalog(catalogContainer);
  }

  renderCatalog(catalogContainer) {
    for (const image of Object.values(MICROSERVICES)) {
      const item = document.createElement('li');
      item.append(createPodChip(image.color, image.shortLabel, image.label, 'running'));
      const text = document.createElement('span');
      text.innerHTML = '<strong></strong> <small></small>';
      text.querySelector('strong').textContent = image.label;
      text.querySelector('small').textContent = tr(`${image.purpose} (${image.cpuMillicores / 1000} CPU · ${image.memoryMiB} MiB · imagen ${image.imageSizeMB} MB)`, `${image.purpose} (${image.cpuMillicores / 1000} CPU · ${image.memoryMiB} MiB · image ${image.imageSizeMB} MB)`);
      item.appendChild(text);
      catalogContainer.appendChild(item);
    }
  }

  update(clusterSnapshot) {
    this.nodesContainer.replaceChildren(
      ...clusterSnapshot.nodes.map((node) => {
        const card = document.createElement('article');
        card.className = 'cluster-node';
        const title = document.createElement('h3');
        title.textContent = `${node.label} · Docker Engine`;
        const pods = document.createElement('div');
        pods.className = 'pod-list';
        for (const pod of node.pods) {
          const image = MICROSERVICES[pod.imageId];
          pods.appendChild(createPodChip(image.color, image.shortLabel, `${image.label}: ${POD_STATE_LABELS[pod.state]}${pod.reason ? ` · ${pod.reason}` : ''}`, pod.state));
        }
        if (node.pods.length === 0) {
          pods.textContent = tr('Sin contenedores', 'No containers');
        }
        card.append(
          title,
          createUsageBar('CPU', node.cpuUsed, node.cpuCapacity, 'm'),
          createUsageBar(tr('Memoria', 'Memory'), node.memoryUsed, node.memoryCapacity, 'MiB'),
          pods
        );
        return card;
      })
    );
    this.cloudContainer.replaceChildren(
      ...clusterSnapshot.cloudPods.map((pod) => createPodChip(pod.color, pod.shortLabel, pod.label, pod.state))
    );
    if (this.deploymentsBody) {
      this.renderDeployments(clusterSnapshot.deployments);
    }
    this.eventsList.replaceChildren(
      ...[...clusterSnapshot.recentEvents].reverse().map((event) => {
        const item = document.createElement('li');
        item.className = `event-${event.kind}`;
        item.textContent = `${event.time.toFixed(1)} s · ${event.text}`;
        return item;
      })
    );
  }

  renderDeployments(deployments) {
    this.deploymentsBody.replaceChildren(
      ...deployments.map((deployment) => {
        const row = document.createElement('tr');
        const image = MICROSERVICES[deployment.imageId];
        const cells = [
          deployment.name,
          DEPLOYMENT_ORIGIN_LABELS[deployment.origin],
          `${image.label} · ${deployment.nodeId}`,
          tr(`${deployment.readyReplicas}/${deployment.replicas}${deployment.pendingReplicas > 0 ? ` (${deployment.pendingReplicas} pendiente)` : ''}`, `${deployment.readyReplicas}/${deployment.replicas}${deployment.pendingReplicas > 0 ? ` (${deployment.pendingReplicas} pending)` : ''}`)
        ];
        for (const text of cells) {
          const cell = document.createElement('td');
          cell.textContent = text;
          row.appendChild(cell);
        }
        row.className = `deployment-origin-${deployment.origin}`;
        return row;
      })
    );
  }
}
