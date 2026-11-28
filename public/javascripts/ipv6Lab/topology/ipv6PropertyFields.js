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
    createSectionTitle('RAN: cuota de PRB por slice (%)'),
    ...SLICES.map((slice) =>
      createNumberField(slice.label, fiveG.prbSharePercentBySlice[slice.id], { minimum: 0, step: 1 }, (share) =>
        updateFiveG({ prbSharePercentBySlice: { ...fiveG.prbSharePercentBySlice, [slice.id]: share } })
      )
    ),
    createSectionTitle('TN y CN'),
    createNumberField('Latencia TN N3 (ms)', fiveG.transportLatencyMs, { minimum: 0, step: 0.5 }, (transportLatencyMs) =>
      updateFiveG({ transportLatencyMs })
    ),
    createNumberField('Hasta UPF central (ms)', fiveG.centralUpfLatencyMs, { minimum: 0, step: 0.5 }, (centralUpfLatencyMs) =>
      updateFiveG({ centralUpfLatencyMs })
    ),
    createSectionTitle('Ubicación del UPF por slice'),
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
      createReadOnlyField('Tipo', IPV6_NODE_TYPES[node.type].label),
      createReadOnlyField('Identificador', node.id),
      createTextField('Nombre', node.label, (label) => updateNode({ label: label || node.id }))
    ];

    if (node.type === 'router') {
      fields.push(
        createTextField('Loopback IPv6', node.loopback, (loopback) => updateNode({ loopback })),
        createTextField('Localizador SRv6', node.srv6Locator, (srv6Locator) => updateNode({ srv6Locator })),
        createSectionTitle('Recursos para contenedores (Docker)'),
        createNumberField('CPU (milicores)', node.cpuMillicores, { minimum: 0, step: 100 }, (cpuMillicores) =>
          updateNode({ cpuMillicores })
        ),
        createNumberField('Memoria (MiB)', node.memoryMiB, { minimum: 0, step: 256 }, (memoryMiB) => updateNode({ memoryMiB }))
      );
    }
    if (node.type === 'server') {
      fields.push(createTextField('Prefijo IPv6', node.prefix, (prefix) => updateNode({ prefix })));
    }
    if (node.type === 'cloud') {
      fields.push(
        createNumberField('Latencia de control (ms)', node.controlChannelLatencyMs, { minimum: 0, step: 1 }, (controlChannelLatencyMs) =>
          updateNode({ controlChannelLatencyMs })
        )
      );
    }
    if (node.type === 'access') {
      fields.push(
        createSelectField(
          'Tecnología',
          mapCatalogLabels(ACCESS_TECHNOLOGIES, (technology) => technology.fullName),
          node.accessTechnology,
          (technologyId) => {
            const changes = createAccessTechnologyChanges(technologyId);
            if (node.label === `Acceso ${ACCESS_TECHNOLOGIES[node.accessTechnology].label}`) {
              changes.label = `Acceso ${ACCESS_TECHNOLOGIES[technologyId].label}`;
            }
            updateNode(changes);
            refresh();
          }
        ),
        createTextField('Prefijo IPv6', node.prefix, (prefix) => updateNode({ prefix })),
        createNumberField('Capacidad (Mbps)', node.capacityMbps, { minimum: 0, step: 10 }, (capacityMbps) => updateNode({ capacityMbps })),
        createSectionTitle('Tráfico ofrecido (Mbps)'),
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
