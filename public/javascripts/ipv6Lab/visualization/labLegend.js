import { CONTROL_PROTOCOLS } from '../catalog/protocolCatalog.js';
import { CHUNK_TYPES, SCTP_STREAMS } from '../sctp/sctpCatalog.js';

const LINK_LEGEND = [
  { color: '#2E9E5B', label: '< 50 %' },
  { color: '#C98A12', label: '50–80 %' },
  { color: '#E4572E', label: '80–100 %' },
  { color: '#A11D1D', label: 'saturado' }
];

function createItem(swatchClass, color, text) {
  const item = document.createElement('li');
  const swatch = document.createElement('span');
  swatch.className = swatchClass;
  swatch.style.backgroundColor = color;
  item.append(swatch, text);
  return item;
}

function createGroup(title, items) {
  const group = document.createElement('div');
  group.className = 'legend-group';
  const heading = document.createElement('span');
  heading.className = 'legend-heading';
  heading.textContent = title;
  const list = document.createElement('ul');
  list.className = 'traffic-legend';
  list.append(...items);
  group.append(heading, list);
  return group;
}

const VISIBILITY_SWITCHES = [
  { layer: 'user', label: 'Plano de usuario', isVisible: true },
  { layer: 'control', label: 'Plano de control', isVisible: true, requires: 'showControlPlane' },
  { layer: 'lanes', label: 'Carriles por slice en los enlaces', isVisible: false, requires: 'showLanes' }
];

// Legend of the lab canvas plus switches to show or hide each plane; only what the level shows is listed
export function renderLabLegend(containerElement, { onVisibilityChange, slices, visibleLayers, showControlPlane, showLanes, showContainers, showSctp }) {
  const conditions = { showControlPlane, showLanes };
  const switches = document.createElement('div');
  switches.className = 'legend-switches';
  for (const { layer: plane, label, requires } of VISIBILITY_SWITCHES) {
    if ((requires && !conditions[requires]) || (showSctp && plane === 'user')) {
      continue;
    }
    const switchLabel = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = visibleLayers[plane];
    input.addEventListener('change', () => onVisibilityChange(plane, input.checked));
    switchLabel.append(input, ` ${label}`);
    switches.appendChild(switchLabel);
  }
  const groups = [];
  if (showSctp) {
    groups.push(
      createGroup('Chunks DATA (●) por stream', SCTP_STREAMS.map((stream) => createItem('legend-swatch', stream.color, stream.label))),
      createGroup(
        'Chunks de control (◆)',
        ['INIT', 'SACK', 'HEARTBEAT', 'SHUTDOWN'].map((type) => createItem('legend-diamond', CHUNK_TYPES[type].color, type === 'INIT' ? 'INIT / COOKIE' : CHUNK_TYPES[type].label))
      )
    );
  } else {
    groups.push(createGroup('Paquetes de usuario (●) por slice', slices.map((slice) => createItem('legend-swatch', slice.color, slice.label))));
  }
  if (showControlPlane) {
    groups.push(
      createGroup(
        'Mensajes de control (◆) por protocolo',
        Object.values(CONTROL_PROTOCOLS).map((protocol) => createItem('legend-diamond', protocol.color, `${protocol.label} (${protocol.layer4})`))
      )
    );
  }
  if (!showSctp) {
    groups.push(createGroup('Utilización de enlaces', LINK_LEGEND.map((entry) => createItem('legend-line', entry.color, entry.label))));
  }
  if (showContainers) {
    groups.push(
      createGroup('Contenedores', [
        createItem('legend-square', '#7B4FD6', 'en ejecución'),
        createItem('legend-square is-blinking', '#7B4FD6', 'arrancando'),
        createItem('legend-square is-dashed', 'transparent', 'pendiente'),
        createItem('legend-square', '#C62828', 'caído')
      ])
    );
  }
  containerElement.replaceChildren(switches, ...groups);
}
