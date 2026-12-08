import {
  createReadOnlyField,
  createTextField,
  createNumberField,
  createSelectField
} from '../../editor/formFields.js';
import { buildCommonLinkFields, mapCatalogLabels } from '../../editor/deadInternetPropertyFields.js';
import { ACCESS_TECHNOLOGIES, UPF_PLACEMENTS } from '../catalog/accessTechnologies.js';
import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import { SLICES } from '../catalog/sliceCatalog.js';
import { IPV6_NODE_TYPES } from './ipv6NodeTypes.js';
import { createAccessTechnologyChanges } from './ipv6TopologyProfile.js';
import { tr } from '../../i18n/language.js';

function createSectionTitle(text) {
  const title = document.createElement('p');
  title.className = 'editor-field-section';
  title.textContent = text;
  return title;
}

function buildFiveGFields(node, updateNode) {
  const fiveG = node.fiveG;
  const updateFiveG = (changes) => updateNode({ fiveG: { ...fiveG, ...changes } });
  return [
    createSectionTitle(tr('RAN: cuota de PRB por slice (%)', 'RAN: PRB share per slice (%)')),
    ...SLICES.map((slice) =>
      createNumberField(slice.label, fiveG.prbSharePercentBySlice[slice.id], { minimum: 0, step: 1 }, (share) =>
        updateFiveG({ prbSharePercentBySlice: { ...fiveG.prbSharePercentBySlice, [slice.id]: share } })
      )
    ),
    createSectionTitle(tr('TN y CN', 'TN and CN')),
    createNumberField(tr('Latencia TN N3 (ms)', 'TN N3 latency (ms)'), fiveG.transportLatencyMs, { minimum: 0, step: 0.5 }, (transportLatencyMs) =>
      updateFiveG({ transportLatencyMs })
    ),
    createNumberField(tr('Hasta UPF central (ms)', 'To central UPF (ms)'), fiveG.centralUpfLatencyMs, { minimum: 0, step: 0.5 }, (centralUpfLatencyMs) =>
      updateFiveG({ centralUpfLatencyMs })
    ),
    createSectionTitle(tr('Ubicación del UPF por slice', 'UPF placement per slice')),
    ...SLICES.map((slice) =>
      createSelectField(slice.label, UPF_PLACEMENTS, fiveG.upfPlacementBySlice[slice.id], (placement) =>
        updateFiveG({ upfPlacementBySlice: { ...fiveG.upfPlacementBySlice, [slice.id]: placement } })
      )
    )
  ];
}

// Form fields of the IPv6 lab elements
export const IPV6_PROPERTY_FIELDS = {
  buildNodeFields(node, { updateNode, refresh }) {
    const fields = [
      createReadOnlyField(tr('Tipo', 'Type'), IPV6_NODE_TYPES[node.type].label),
      createReadOnlyField(tr('Identificador', 'Identifier'), node.id),
      createTextField(tr('Nombre', 'Name'), node.label, (label) => updateNode({ label: label || node.id }))
    ];

    if (node.type === 'router') {
      fields.push(
        createTextField('Loopback IPv6', node.loopback, (loopback) => updateNode({ loopback })),
        createTextField(tr('Localizador SRv6', 'SRv6 locator'), node.srv6Locator, (srv6Locator) => updateNode({ srv6Locator })),
        createSectionTitle(tr('Recursos para contenedores (Docker)', 'Resources for containers (Docker)')),
        createNumberField(tr('CPU (milicores)', 'CPU (millicores)'), node.cpuMillicores, { minimum: 0, step: 100 }, (cpuMillicores) =>
          updateNode({ cpuMillicores })
        ),
        createNumberField(tr('Memoria (MiB)', 'Memory (MiB)'), node.memoryMiB, { minimum: 0, step: 256 }, (memoryMiB) => updateNode({ memoryMiB }))
      );
    }
    if (node.type === 'server') {
      fields.push(createTextField(tr('Prefijo IPv6', 'IPv6 prefix'), node.prefix, (prefix) => updateNode({ prefix })));
    }
    if (node.type === 'cloud') {
      fields.push(
        createNumberField(tr('Latencia de control (ms)', 'Control latency (ms)'), node.controlChannelLatencyMs, { minimum: 0, step: 1 }, (controlChannelLatencyMs) =>
          updateNode({ controlChannelLatencyMs })
        )
      );
    }
    if (node.type === 'access') {
      fields.push(
        createSelectField(
          tr('Tecnología', 'Technology'),
          mapCatalogLabels(ACCESS_TECHNOLOGIES, (technology) => technology.fullName),
          node.accessTechnology,
          (technologyId) => {
            const changes = createAccessTechnologyChanges(technologyId);
            if (node.label === tr(`Acceso ${ACCESS_TECHNOLOGIES[node.accessTechnology].label}`, `${ACCESS_TECHNOLOGIES[node.accessTechnology].label} access`)) {
              changes.label = tr(`Acceso ${ACCESS_TECHNOLOGIES[technologyId].label}`, `${ACCESS_TECHNOLOGIES[technologyId].label} access`);
            }
            updateNode(changes);
            refresh();
          }
        ),
        createTextField(tr('Prefijo IPv6', 'IPv6 prefix'), node.prefix, (prefix) => updateNode({ prefix })),
        createNumberField(tr('Capacidad (Mbps)', 'Capacity (Mbps)'), node.capacityMbps, { minimum: 0, step: 10 }, (capacityMbps) => updateNode({ capacityMbps })),
        createSectionTitle(tr('Tráfico ofrecido (Mbps)', 'Offered traffic (Mbps)')),
        ...TRAFFIC_TYPES.map((trafficType) =>
          createNumberField(trafficType.shortLabel, node.demandMbpsByType[trafficType.id], { minimum: 0, step: 1 }, (demand) =>
            updateNode({ demandMbpsByType: { ...node.demandMbpsByType, [trafficType.id]: demand } })
          )
        )
      );
      if (node.fiveG) {
        fields.push(...buildFiveGFields(node, updateNode));
      }
    }
    return fields;
  },

  buildLinkFields(link, context) {
    return buildCommonLinkFields(link, context);
  }
};
