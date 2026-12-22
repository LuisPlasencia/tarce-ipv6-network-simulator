import { CONTROL_PROTOCOLS } from '../catalog/protocolCatalog.js';
import { CHUNK_TYPES, SCTP_STREAMS } from '../sctp/sctpCatalog.js';
import { tr } from '../../i18n/language.js';

const LINK_LEGEND = [
  { color: '#2E9E5B', label: '< 50 %' },
  { color: '#C98A12', label: '50–80 %' },
  { color: '#E4572E', label: '80–100 %' },
  { color: '#A11D1D', label: tr('saturado', 'saturated') }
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
  { layer: 'user', label: tr('Plano de usuario', 'User plane'), isVisible: true },
  { layer: 'control', label: tr('Plano de control', 'Control plane'), isVisible: true, requires: 'showControlPlane' },
  { layer: 'lanes', label: tr('Carriles por slice en los enlaces', 'Per-slice lanes on the links'), isVisible: false, requires: 'showLanes' }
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
      createGroup(tr('Chunks DATA (●) por stream', 'DATA chunks (●) per stream'), SCTP_STREAMS.map((stream) => createItem('legend-swatch', stream.color, stream.label))),
      createGroup(
        tr('Chunks de control (◆)', 'Control chunks (◆)'),
        ['INIT', 'SACK', 'HEARTBEAT', 'SHUTDOWN'].map((type) => createItem('legend-diamond', CHUNK_TYPES[type].color, type === 'INIT' ? 'INIT / COOKIE' : CHUNK_TYPES[type].label))
      )
    );
  } else {
    groups.push(createGroup(tr('Paquetes de usuario (●) por slice', 'User packets (●) per slice'), slices.map((slice) => createItem('legend-swatch', slice.color, slice.label))));
  }
  if (showControlPlane) {
    groups.push(
      createGroup(
        tr('Mensajes de control (◆) por protocolo', 'Control messages (◆) per protocol'),
        Object.values(CONTROL_PROTOCOLS).map((protocol) => createItem('legend-diamond', protocol.color, `${protocol.label} (${protocol.layer4})`))
      )
    );
  }
  if (!showSctp) {
    groups.push(createGroup(tr('Utilización de enlaces', 'Link utilisation'), LINK_LEGEND.map((entry) => createItem('legend-line', entry.color, entry.label))));
  }
  if (showContainers) {
    groups.push(
      createGroup(tr('Contenedores', 'Containers'), [
        createItem('legend-square', '#7B4FD6', tr('en ejecución', 'running')),
        createItem('legend-square is-blinking', '#7B4FD6', tr('arrancando', 'starting')),
        createItem('legend-square is-dashed', 'transparent', tr('pendiente', 'pending')),
        createItem('legend-square', '#C62828', tr('caído', 'crashed')),
        createItem('legend-line', '#2F5BEA', tr('CPU reservada', 'reserved CPU')),
        createItem('legend-line', '#17A2B8', tr('memoria reservada', 'reserved memory'))
      ])
    );
  }
  containerElement.replaceChildren(switches, ...groups);
}
