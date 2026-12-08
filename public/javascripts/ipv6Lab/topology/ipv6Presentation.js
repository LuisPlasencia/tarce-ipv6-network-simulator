import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { tr } from '../../i18n/language.js';

const CONTROL_CHANNEL_COLOR = '#8A97A6';
const N2_CHANNEL_COLOR = '#E4572E';

const ACCESS_FILL_TINT = 0.15;

// Cytoscape does not accept hex colours with alpha, so the light fill is mixed with white instead
function tintWithWhite(hexColor, colorWeight) {
  const channels = [1, 3, 5].map((start) => parseInt(hexColor.slice(start, start + 2), 16));
  const mixedChannels = channels.map((channel) => Math.round(255 - (255 - channel) * colorWeight));
  return `rgb(${mixedChannels.join(', ')})`;
}

const ACCESS_TECHNOLOGY_STYLES = Object.entries(ACCESS_TECHNOLOGIES).map(([technologyId, technology]) => ({
  selector: `node[type = "access"][technology = "${technologyId}"]`,
  style: { 'border-color': technology.color, 'background-color': tintWithWhite(technology.color, ACCESS_FILL_TINT) }
}));

// How the IPv6 lab draws its nodes, plus the control channels from the cloud that are not data links
export const IPV6_PRESENTATION = {
  nodeStyles: [
    {
      selector: 'node[type = "router"]',
      style: { shape: 'ellipse', width: 40, height: 40, 'background-color': '#2F5BEA', 'border-width': 2, 'border-color': '#FFFFFF' }
    },
    {
      selector: 'node[type = "access"]',
      style: { shape: 'round-rectangle', width: 62, height: 34, 'border-width': 3 }
    },
    ...ACCESS_TECHNOLOGY_STYLES,
    { selector: 'node[type = "server"]', style: { shape: 'barrel', width: 44, height: 48, 'background-color': '#1B2A3A' } },
    {
      selector: 'node[type = "cloud"]',
      style: {
        shape: 'round-rectangle',
        width: 190,
        height: 54,
        'background-color': '#E8F0FE',
        'border-width': 2,
        'border-style': 'dashed',
        'border-color': '#326CE5',
        'text-valign': 'center',
        'text-margin-y': 0,
        'font-weight': 600,
        'text-background-opacity': 0
      }
    }
  ],

  extraStyles: [
    {
      selector: 'edge.control-channel',
      style: { width: 1, 'line-color': CONTROL_CHANNEL_COLOR, 'line-style': 'dashed', 'line-dash-pattern': [4, 4], opacity: 0.7 }
    },
    {
      selector: 'edge.n2-channel',
      style: { width: 1.5, 'line-color': N2_CHANNEL_COLOR, 'line-style': 'dashed', 'line-dash-pattern': [2, 4], opacity: 0.8 }
    }
  ],

  buildNodeLabel(node, annotation) {
    if (node.type === 'cloud') {
      return tr(`${node.label}\nKubernetes · SDN · GenIA · 5GC`, `${node.label}\nKubernetes · SDN · GenAI · 5GC`);
    }
    if (node.type === 'router') {
      return `${node.label}\n${node.loopback || ''}`;
    }
    if (node.type === 'access') {
      const technology = ACCESS_TECHNOLOGIES[node.accessTechnology];
      const utilizationLine = annotation ? `\n${annotation}` : '';
      return `${node.label}\n${technology ? technology.fullName : ''}\n${node.prefix || ''}${utilizationLine}`;
    }
    return `${node.label}\n${node.prefix || ''}`;
  },

  // OpenFlow/Kubernetes/gNMI channels go from the cloud to every router, and NGAP (N2) from the cloud to every 5G access
  buildExtraElements(definition) {
    const cloudNode = definition.nodes.find((node) => node.type === 'cloud');
    if (!cloudNode) {
      return [];
    }
    return definition.nodes.flatMap((node) => {
      if (node.type === 'router') {
        return [{ group: 'edges', data: { id: `control:${node.id}`, source: cloudNode.id, target: node.id, width: 1 }, classes: 'control-channel' }];
      }
      if (node.type === 'access' && node.accessTechnology === '5g') {
        return [{ group: 'edges', data: { id: `n2:${node.id}`, source: cloudNode.id, target: node.id, width: 1 }, classes: 'n2-channel' }];
      }
      return [];
    });
  }
};
