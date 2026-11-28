import { ACCESS_TECHNOLOGIES, SERVER_SERVICES, NODE_TYPES } from '../topology/networkCatalog.js';
import { TRAFFIC_CLASSES } from '../shared/trafficClasses.js';
import {
  createReadOnlyField,
  createTextField,
  createNumberField,
  createSelectField,
  createCheckboxGroup
} from './formFields.js';

export function mapCatalogLabels(catalog, pickLabel) {
  return Object.fromEntries(Object.entries(catalog).map(([key, entry]) => [key, pickLabel(entry)]));
}

export function buildCommonLinkFields(link, { updateLink, getNode }) {
  const sourceNode = getNode(link.source);
  const targetNode = getNode(link.target);
  return [
    createReadOnlyField('Enlace', `${sourceNode.label} ↔ ${targetNode.label}`),
    createNumberField('Latencia (ms)', link.latencyMs, { minimum: 0, step: 0.5 }, (latencyMs) => updateLink({ latencyMs })),
    createNumberField('Ancho de banda (Mbps)', link.bandwidthMbps, { minimum: 0, step: 'any' }, (bandwidthMbps) =>
      updateLink({ bandwidthMbps })
    ),
    createNumberField('Tasa de pérdida (0–1)', link.lossRate, { minimum: 0, step: 0.0001 }, (lossRate) => updateLink({ lossRate }))
  ];
}

// Form fields of the dead Internet simulator elements
export const DEAD_INTERNET_PROPERTY_FIELDS = {
  buildNodeFields(node, { updateNode, refresh }) {
    const fields = [
      createReadOnlyField('Tipo', NODE_TYPES[node.type].label),
      createReadOnlyField('Identificador', node.id),
      createTextField('Nombre', node.label, (label) => updateNode({ label: label || node.id }))
    ];

    if (node.type === 'router') {
      fields.push(createTextField('Dirección IP', node.ip, (ip) => updateNode({ ip })));
    }
    if (node.type === 'server') {
      fields.push(
        createSelectField('Servicio', mapCatalogLabels(SERVER_SERVICES, (service) => service.label), node.service, (service) =>
          updateNode({ service })
        ),
        createTextField('Dirección IP', node.ip, (ip) => updateNode({ ip }))
      );
    }
    if (node.type === 'access') {
      fields.push(
        createSelectField(
          'Tecnología',
          mapCatalogLabels(ACCESS_TECHNOLOGIES, (technology) => technology.label),
          node.accessTechnology,
          (accessTechnology) => {
            // Changing the technology resets the hosted agents to its typical users, and the name if it was the default one
            const previousDefaultLabel = `Acceso ${ACCESS_TECHNOLOGIES[node.accessTechnology].label}`;
            const changes = {
              accessTechnology,
              hostedAgentClasses: [...ACCESS_TECHNOLOGIES[accessTechnology].defaultHostedClasses]
            };
            if (node.label === previousDefaultLabel) {
              changes.label = `Acceso ${ACCESS_TECHNOLOGIES[accessTechnology].label}`;
            }
            updateNode(changes);
            refresh();
          }
        ),
        createTextField('Subred (CIDR)', node.subnet, (subnet) => updateNode({ subnet })),
        createCheckboxGroup(
          'Agentes alojados',
          TRAFFIC_CLASSES.map((trafficClass) => ({ value: trafficClass.id, label: trafficClass.label, color: trafficClass.color })),
          node.hostedAgentClasses || [],
          (hostedAgentClasses) => updateNode({ hostedAgentClasses })
        )
      );
    }
    return fields;
  },

  buildLinkFields(link, context) {
    return buildCommonLinkFields(link, context);
  }
};
