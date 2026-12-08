import { tr } from '../i18n/language.js';

// How the dead Internet simulator draws its nodes on the topology view
export const DEAD_INTERNET_PRESENTATION = {
  nodeStyles: [
    { selector: 'node[type = "router"]', style: { shape: 'ellipse', width: 38, height: 38, 'background-color': '#2F5BEA' } },
    {
      selector: 'node[type = "access"]',
      style: { shape: 'round-rectangle', width: 48, height: 30, 'background-color': '#FFFFFF', 'border-width': 2, 'border-color': '#1B2A3A' }
    },
    { selector: 'node[type = "server"]', style: { shape: 'rectangle', width: 34, height: 40, 'background-color': '#1B2A3A' } }
  ],

  buildNodeLabel(node, agentCount) {
    const addressLine = node.subnet || node.ip || '';
    const agentLine = node.type === 'access' ? tr(`\n${agentCount || 0} agentes`, `\n${agentCount || 0} agents`) : '';
    return `${node.label}\n${addressLine}${agentLine}`;
  },

  buildExtraElements() {
    return [];
  }
};
