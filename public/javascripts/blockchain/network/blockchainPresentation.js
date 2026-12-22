import { tr } from '../../i18n/language.js';

export const PEER_COLORS = { online: '#1E9E6A', offline: '#B8C2CC', selected: '#F2A900', miner: '#E0A100', attacker: '#C62828' };

function iconUrl(svgBody, strokeColor) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${strokeColor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${svgBody}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// A lightning bolt (work) for miners, a stack of blocks for full nodes (they keep the whole chain), a phone for light clients
const ROLE_ICONS = {
  miner: iconUrl('<path d="M13 2 L4 14 H11 L10 22 L20 9 H13 Z" fill="#E0A100"/>', '#8A5A00'),
  fullNode: iconUrl('<rect x="5" y="2.5" width="14" height="5" rx="1"/><rect x="5" y="9.5" width="14" height="5" rx="1"/><rect x="5" y="16.5" width="14" height="5" rx="1"/>', '#1E7A55'),
  lightClient: iconUrl('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>', '#5B6B7C'),
  crashed: iconUrl('<path d="M12 3v9"/><path d="M6.5 6.5a8 8 0 1 0 11 0"/>', '#C62828')
};
const ROLE_ICON_SIZE = 20;

function roleIconStyle(iconUrlValue) {
  return { 'background-image': iconUrlValue, 'background-width': ROLE_ICON_SIZE, 'background-height': ROLE_ICON_SIZE, 'background-fit': 'none', 'background-clip': 'none' };
}

// Routers in the operator's blue; terminals as rounded boxes whose border says whether their peer is online
export const BLOCKCHAIN_PRESENTATION = {
  nodeStyles: [
    {
      selector: 'node[type = "router"]',
      style: { shape: 'ellipse', width: 36, height: 36, 'background-color': '#2F5BEA', 'border-width': 2, 'border-color': '#FFFFFF' }
    },
    {
      selector: 'node[type = "terminal"]',
      style: { shape: 'round-rectangle', width: 46, height: 32, 'background-color': '#F3F5F8', 'border-width': 3, 'border-color': PEER_COLORS.offline, 'font-size': 15, 'text-margin-y': 4 }
    },
    { selector: 'node[type = "terminal"].peer-online', style: { 'border-color': PEER_COLORS.online, 'background-color': '#E6F5EE' } },
    { selector: 'node[type = "terminal"].peer-miner', style: { 'border-color': PEER_COLORS.miner, 'background-color': '#FFF6DD' } },
    { selector: 'node[type = "terminal"].peer-attacker', style: { 'border-color': PEER_COLORS.attacker, 'background-color': '#FCEBEB' } },
    { selector: 'node[type = "terminal"].role-miner', style: roleIconStyle(ROLE_ICONS.miner) },
    { selector: 'node[type = "terminal"].role-miner[minerColor]', style: { 'border-color': 'data(minerColor)' } },
    { selector: 'node[type = "terminal"].role-full-node', style: roleIconStyle(ROLE_ICONS.fullNode) },
    { selector: 'node[type = "terminal"].role-light-client', style: { ...roleIconStyle(ROLE_ICONS.lightClient), 'border-style': 'dotted' } },
    { selector: 'node[type = "terminal"].is-crashed', style: { ...roleIconStyle(ROLE_ICONS.crashed), 'background-color': '#D5DAE0', 'border-color': '#C62828', color: '#8E1B1B' } },
    { selector: 'node[type = "terminal"].is-behind', style: { 'border-style': 'dashed' } },
    { selector: 'node[type = "terminal"].peer-focus', style: { 'border-color': PEER_COLORS.selected, 'border-width': 4 } },
    { selector: 'node.just-adopted', style: { 'underlay-color': '#1E9E6A', 'underlay-opacity': 0.3, 'underlay-padding': 7, 'underlay-shape': 'round-rectangle' } },
    { selector: 'node.just-mined', style: { 'underlay-color': '#F2A900', 'underlay-opacity': 0.55, 'underlay-padding': 12, 'underlay-shape': 'round-rectangle' } }
  ],
  extraStyles: [],
  buildExtraElements: () => [],
  buildNodeLabel: (node, annotation) => {
    if (node.type !== 'terminal') {
      return node.label;
    }
    if (!annotation) return node.label;
    const chordLine = annotation.chordId === undefined ? node.label : `${node.label} #${annotation.chordId}`;
    return annotation.balanceText ? `${chordLine}\n${annotation.balanceText}` : chordLine;
  }
};

export function describeTerminalRole(isOnline) {
  return isOnline ? tr('peer activo', 'active peer') : tr('sin conectar al anillo', 'not on the ring');
}
