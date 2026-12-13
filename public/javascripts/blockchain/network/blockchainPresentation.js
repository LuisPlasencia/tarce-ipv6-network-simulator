import { tr } from '../../i18n/language.js';

export const PEER_COLORS = { online: '#1E9E6A', offline: '#B8C2CC', selected: '#F2A900', miner: '#E0A100', attacker: '#C62828' };

// Routers in the operator's blue; terminals as rounded boxes whose border says whether their peer is online
export const BLOCKCHAIN_PRESENTATION = {
  nodeStyles: [
    {
      selector: 'node[type = "router"]',
      style: { shape: 'ellipse', width: 38, height: 38, 'background-color': '#2F5BEA', 'border-width': 2, 'border-color': '#FFFFFF' }
    },
    {
      selector: 'node[type = "terminal"]',
      style: { shape: 'round-rectangle', width: 40, height: 28, 'background-color': '#F3F5F8', 'border-width': 3, 'border-color': PEER_COLORS.offline, 'font-size': 11 }
    },
    { selector: 'node[type = "terminal"].peer-online', style: { 'border-color': PEER_COLORS.online, 'background-color': '#E6F5EE' } },
    { selector: 'node[type = "terminal"].peer-miner', style: { 'border-color': PEER_COLORS.miner, 'background-color': '#FFF6DD' } },
    { selector: 'node[type = "terminal"].peer-attacker', style: { 'border-color': PEER_COLORS.attacker, 'background-color': '#FCEBEB' } },
    { selector: 'node[type = "terminal"].peer-focus', style: { 'border-color': PEER_COLORS.selected, 'border-width': 4 } }
  ],
  extraStyles: [],
  buildExtraElements: () => [],
  buildNodeLabel: (node, annotation) => {
    if (node.type !== 'terminal') {
      return node.label;
    }
    return annotation === undefined ? node.label : `${node.label}\n#${annotation}`;
  }
};

export function describeTerminalRole(isOnline) {
  return isOnline ? tr('peer activo', 'active peer') : tr('sin conectar al anillo', 'not on the ring');
}
