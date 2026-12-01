import { MICROSERVICES, DEPLOYABLE_IMAGE_IDS, findImageIdByReference, createDefaultImageParameters } from '../catalog/microserviceCatalog.js';
import { parseYamlDocuments, getLineNumber, YamlSyntaxError } from './yamlSubsetParser.js';

export const MAXIMUM_DECLARED_REPLICAS = 6;
const DEPLOYMENT_NAME_PATTERN = /^[a-z0-9]([a-z0-9-]{0,40}[a-z0-9])?$/;

function quote(value) {
  return `"${value}"`;
}

function formatMemory(memoryMiB) {
  return memoryMiB % 1024 === 0 ? `${memoryMiB / 1024}Gi` : `${memoryMiB}Mi`;
}

// Writes the declared deployments as Kubernetes Deployment manifests (one YAML document each)
export function encodeDeployments(deployments) {
  return deployments
    .map((deployment) => {
      const image = MICROSERVICES[deployment.imageId];
      const environmentLines = image.parameters.flatMap((parameter) => [
        `            - name: ${parameter.environmentVariable}`,
        `              value: ${quote(deployment.parameters?.[parameter.id] ?? parameter.defaultValue)}`
      ]);
      return [
        'apiVersion: apps/v1',
        'kind: Deployment',
        'metadata:',
        `  name: ${deployment.name}`,
        'spec:',
        `  replicas: ${deployment.replicas}`,
        '  template:',
        '    spec:',
        `      nodeName: ${deployment.nodeId}`,
        '      containers:',
        `        - name: ${deployment.imageId}`,
        `          image: ${image.image}`,
        '          resources:',
        '            requests:',
        `              cpu: ${deployment.cpuMillicores ?? image.cpuMillicores}m`,
        `              memory: ${formatMemory(deployment.memoryMiB ?? image.memoryMiB)}`,
        ...(environmentLines.length > 0 ? ['          env:', ...environmentLines] : [])
      ].join('\n');
    })
    .join('\n---\n');
}

export function parseCpuMillicores(value) {
  const text = String(value).trim();
  const match = /^(\d+(?:\.\d+)?)(m?)$/.exec(text);
  if (!match) {
    return null;
  }
  return Math.round(match[2] === 'm' ? Number(match[1]) : Number(match[1]) * 1000);
}

export function parseMemoryMiB(value) {
  const match = /^(\d+(?:\.\d+)?)(Mi|Gi)$/.exec(String(value).trim());
  if (!match) {
    return null;
  }
  return Math.round(match[2] === 'Gi' ? Number(match[1]) * 1024 : Number(match[1]));
}

function readPath(root, path) {
  let parent = null;
  let current = root;
  for (const key of path) {
    if (current === null || typeof current !== 'object') {
      return { value: undefined, parent, key };
    }
    parent = current;
    current = current[key];
  }
  return { value: current, parent, key: path[path.length - 1] };
}

class DocumentReader {
  constructor(root, startLine, errors) {
    this.root = root;
    this.startLine = startLine;
    this.errors = errors;
  }

  fail(message, path = []) {
    const { parent, key } = readPath(this.root, path);
    const lineNumber = (parent && getLineNumber(parent, key)) || this.startLine;
    this.errors.push({ lineNumber, message: `Línea ${lineNumber}: ${message}` });
    return null;
  }

  require(path, description) {
    const { value } = readPath(this.root, path);
    if (value === undefined || value === null) {
      return this.fail(`falta ${description} (${path.join('.')}).`, path.slice(0, -1));
    }
    return value;
  }
}

function decodeDocument(root, startLine, { routerIds, errors }) {
  const reader = new DocumentReader(root, startLine, errors);
  if (root === null || typeof root !== 'object' || Array.isArray(root)) {
    return reader.fail('cada documento debe ser un objeto de Kubernetes.');
  }
  if (root.apiVersion !== 'apps/v1' || root.kind !== 'Deployment') {
    return reader.fail('solo se admiten objetos «apiVersion: apps/v1» y «kind: Deployment».', ['kind']);
  }
  const name = reader.require(['metadata', 'name'], 'el nombre');
  if (name !== null && !DEPLOYMENT_NAME_PATTERN.test(String(name))) {
    reader.fail(`el nombre «${name}» solo puede llevar minúsculas, cifras y guiones.`, ['metadata', 'name']);
  }
  const replicas = reader.require(['spec', 'replicas'], 'el número de réplicas');
  if (replicas !== null && (!Number.isInteger(replicas) || replicas < 0 || replicas > MAXIMUM_DECLARED_REPLICAS)) {
    reader.fail(`replicas debe ser un entero entre 0 y ${MAXIMUM_DECLARED_REPLICAS}.`, ['spec', 'replicas']);
  }
  const nodeId = reader.require(['spec', 'template', 'spec', 'nodeName'], 'el router donde se despliega');
  if (nodeId !== null && !routerIds.includes(String(nodeId))) {
    reader.fail(`el router «${nodeId}» no existe (routers: ${routerIds.join(', ')}).`, ['spec', 'template', 'spec', 'nodeName']);
  }
  const containers = reader.require(['spec', 'template', 'spec', 'containers'], 'la lista de contenedores');
  if (containers === null) {
    return null;
  }
  if (!Array.isArray(containers) || containers.length !== 1) {
    return reader.fail('cada Deployment de este laboratorio lleva exactamente un contenedor.', ['spec', 'template', 'spec', 'containers']);
  }
  const containerPath = ['spec', 'template', 'spec', 'containers', 0];
  const imageReference = reader.require([...containerPath, 'image'], 'la imagen');
  const imageId = imageReference === null ? null : findImageIdByReference(String(imageReference));
  if (imageReference !== null && (!imageId || !DEPLOYABLE_IMAGE_IDS.includes(imageId))) {
    reader.fail(
      `la imagen «${imageReference}» no está en el registro (${DEPLOYABLE_IMAGE_IDS.map((id) => MICROSERVICES[id].image).join(', ')}).`,
      [...containerPath, 'image']
    );
  }
  if (!imageId) {
    return null;
  }
  const image = MICROSERVICES[imageId];
  const requests = readPath(root, [...containerPath, 'resources', 'requests']).value || {};
  const cpuMillicores = requests.cpu === undefined ? image.cpuMillicores : parseCpuMillicores(requests.cpu);
  if (cpuMillicores === null || cpuMillicores <= 0) {
    reader.fail(`cpu «${requests.cpu}» no es válido (ejemplos: 500m, 1.5).`, [...containerPath, 'resources', 'requests', 'cpu']);
  }
  const memoryMiB = requests.memory === undefined ? image.memoryMiB : parseMemoryMiB(requests.memory);
  if (memoryMiB === null || memoryMiB <= 0) {
    reader.fail(`memory «${requests.memory}» no es válido (ejemplos: 512Mi, 4Gi).`, [...containerPath, 'resources', 'requests', 'memory']);
  }
  const parameters = createDefaultImageParameters(imageId);
  const environment = readPath(root, [...containerPath, 'env']).value || [];
  if (!Array.isArray(environment)) {
    reader.fail('env debe ser una lista de «- name / value».', [...containerPath, 'env']);
  } else {
    environment.forEach((variable, index) => {
      const variablePath = [...containerPath, 'env', index];
      const parameter = image.parameters.find((candidate) => candidate.environmentVariable === variable?.name);
      if (!parameter) {
        const known = image.parameters.map((candidate) => candidate.environmentVariable).join(', ') || 'ninguna';
        reader.fail(`la imagen ${image.image} no usa la variable «${variable?.name}» (admite: ${known}).`, variablePath);
        return;
      }
      const value = Number(variable.value);
      if (!Number.isFinite(value) || value < parameter.minimum || value > parameter.maximum) {
        reader.fail(`${parameter.environmentVariable} debe estar entre ${parameter.minimum} y ${parameter.maximum}.`, [...variablePath, 'value']);
        return;
      }
      parameters[parameter.id] = value;
    });
  }
  return { name: String(name), imageId, nodeId: String(nodeId), replicas, cpuMillicores, memoryMiB, parameters };
}

// Reads manifests back into deployment specs. Returns { deployments, errors }, errors with their line numbers
export function decodeDeployments(text, { routerIds }) {
  const errors = [];
  let documents;
  try {
    documents = parseYamlDocuments(text);
  } catch (error) {
    if (error instanceof YamlSyntaxError) {
      return { deployments: [], errors: [{ lineNumber: error.lineNumber, message: error.message }] };
    }
    throw error;
  }
  const deployments = [];
  const seenNames = new Set();
  for (const document of documents) {
    const errorCountBefore = errors.length;
    const deployment = decodeDocument(document.value, document.startLine, { routerIds, errors });
    if (!deployment || errors.length > errorCountBefore) {
      continue;
    }
    if (seenNames.has(deployment.name)) {
      errors.push({ lineNumber: document.startLine, message: `Línea ${document.startLine}: el nombre «${deployment.name}» se usa en dos manifiestos.` });
      continue;
    }
    seenNames.add(deployment.name);
    deployments.push(deployment);
  }
  return { deployments, errors };
}
