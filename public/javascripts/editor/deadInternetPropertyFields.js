import { ACCESS_TECHNOLOGIES, SERVER_SERVICES, NODE_TYPES } from '../topology/networkCatalog.js';
import { TRAFFIC_CLASSES } from '../shared/trafficClasses.js';
import {
  createReadOnlyField,
  createTextField,
  createNumberField,
  createSelectField,
  createCheckboxGroup
} from './formFields.js';
import { tr } from '../i18n/language.js';

export function mapCatalogLabels(catalog, pickLabel) {
  return Object.fromEntries(Object.entries(catalog).map(([key, entry]) => [key, pickLabel(entry)]));
}

export function buildCommonLinkFields(link, { updateLink, getNode }) {
  const sourceNode = getNode(link.source);
  const targetNode = getNode(link.target);
  return [
    createReadOnlyField(tr('Enlace', 'Link'), `${sourceNode.label} ↔ ${targetNode.label}`),
    createNumberField(tr('Latencia (ms)', 'Latency (ms)'), link.latencyMs, { minimum: 0, step: 0.5 }, (latencyMs) => updateLink({ latencyMs })),
    createNumberField(tr('Ancho de banda (Mbps)', 'Bandwidth (Mbps)'), link.bandwidthMbps, { minimum: 0, step: 'any' }, (bandwidthMbps) =>
      updateLink({ bandwidthMbps })
    ),
    createNumberField(tr('Tasa de pérdida (0–1)', 'Loss rate (0–1)'), link.lossRate, { minimum: 0, step: 0.0001 }, (lossRate) => updateLink({ lossRate }))
  ];
}

// Form fields of the dead Internet simulator elements
export const DEAD_INTERNET_PROPERTY_FIELDS = {
  buildNodeFields(node, { updateNode, refresh }) {
    const fields = [
      createReadOnlyField(tr('Tipo', 'Type'), NODE_TYPES[node.type].label),
      createReadOnlyField(tr('Identificador', 'Identifier'), node.id),
      createTextField(tr('Nombre', 'Name'), node.label, (label) => updateNode({ label: label || node.id }))
    ];

    if (node.type === 'router') {
      fields.push(createTextField(tr('Dirección IP', 'IP address'), node.ip, (ip) => updateNode({ ip })));
    }
    if (node.type === 'server') {
      fields.push(
        createSelectField(tr('Servicio', 'Service'), mapCatalogLabels(SERVER_SERVICES, (service) => service.label), node.service, (service) =>
          updateNode({ service })
        ),
        createTextField(tr('Dirección IP', 'IP address'), node.ip, (ip) => updateNode({ ip }))
      );
    }
    if (node.type === 'access') {
      fields.push(
        createSelectField(
          tr('Tecnología', 'Technology'),
          mapCatalogLabels(ACCESS_TECHNOLOGIES, (technology) => technology.label),
          node.accessTechnology,
          (accessTechnology) => {
            // Changing the technology resets the hosted agents to its typical users, and the name if it was the default one
            const previousDefaultLabel = tr(`Acceso ${ACCESS_TECHNOLOGIES[node.accessTechnology].label}`, `${ACCESS_TECHNOLOGIES[node.accessTechnology].label} access`);
            const changes = {
              accessTechnology,
              hostedAgentClasses: [...ACCESS_TECHNOLOGIES[accessTechnology].defaultHostedClasses]
            };
            if (node.label === previousDefaultLabel) {
              changes.label = tr(`Acceso ${ACCESS_TECHNOLOGIES[accessTechnology].label}`, `${ACCESS_TECHNOLOGIES[accessTechnology].label} access`);
            }
            updateNode(changes);
            refresh();
          }
        ),
        createTextField(tr('Subred (CIDR)', 'Subnet (CIDR)'), node.subnet, (subnet) => updateNode({ subnet })),
        createCheckboxGroup(
          tr('Agentes alojados', 'Hosted agents'),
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
