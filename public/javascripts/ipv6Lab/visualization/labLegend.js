import { SLICES } from '../catalog/sliceCatalog.js';
import { CONTROL_PROTOCOLS } from '../catalog/protocolCatalog.js';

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
  { layer: 'control', label: 'Plano de control', isVisible: true },
  { layer: 'lanes', label: 'Carriles por slice en los enlaces', isVisible: false }
];

// Legend of the lab canvas plus switches to show or hide each plane
export function renderLabLegend(containerElement, { onVisibilityChange }) {
  const switches = document.createElement('div');
  switches.className = 'legend-switches';
  for (const { layer: plane, label, isVisible } of VISIBILITY_SWITCHES) {
    const switchLabel = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = isVisible;
    input.addEventListener('change', () => onVisibilityChange(plane, input.checked));
    switchLabel.append(input, ` ${label}`);
    switches.appendChild(switchLabel);
  }
  containerElement.append(
    switches,
    createGroup('Paquetes de usuario (●) por slice', SLICES.map((slice) => createItem('legend-swatch', slice.color, slice.label))),
    createGroup(
      'Mensajes de control (◆) por protocolo',
      Object.values(CONTROL_PROTOCOLS).map((protocol) => createItem('legend-diamond', protocol.color, `${protocol.label} (${protocol.layer4})`))
    ),
    createGroup('Utilización de enlaces', LINK_LEGEND.map((entry) => createItem('legend-line', entry.color, entry.label))),
    createGroup('Contenedores', [
      createItem('legend-square', '#7B4FD6', 'en ejecución'),
      createItem('legend-square is-blinking', '#7B4FD6', 'arrancando'),
      createItem('legend-square is-dashed', 'transparent', 'pendiente'),
      createItem('legend-square', '#C62828', 'caído')
    ])
  );
}
