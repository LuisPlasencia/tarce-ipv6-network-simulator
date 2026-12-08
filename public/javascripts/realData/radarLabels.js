import { tr } from '../i18n/language.js';

export const LOCATION_OPTIONS = [
  { code: '', label: tr('Mundial', 'Worldwide') },
  { code: 'ES', label: tr('España', 'Spain') },
  { code: 'PT', label: 'Portugal' },
  { code: 'FR', label: tr('Francia', 'France') },
  { code: 'DE', label: tr('Alemania', 'Germany') },
  { code: 'IT', label: tr('Italia', 'Italy') },
  { code: 'GB', label: tr('Reino Unido', 'United Kingdom') },
  { code: 'US', label: tr('Estados Unidos', 'United States') },
  { code: 'MX', label: tr('México', 'Mexico') },
  { code: 'AR', label: 'Argentina' },
  { code: 'CO', label: 'Colombia' },
  { code: 'BR', label: tr('Brasil', 'Brazil') },
  { code: 'IN', label: 'India' },
  { code: 'JP', label: tr('Japón', 'Japan') }
];

export const DATE_RANGE_OPTIONS = [
  { code: '1d', label: tr('Último día', 'Last day') },
  { code: '7d', label: tr('Últimos 7 días', 'Last 7 days') },
  { code: '28d', label: tr('Últimos 28 días', 'Last 28 days') }
];

export const DEVICE_LABELS = { mobile: tr('Móvil', 'Mobile'), desktop: tr('Escritorio', 'Desktop'), other: tr('Otros', 'Other') };

export const CONTENT_TYPE_LABELS = {
  html: 'HTML',
  images: tr('Imágenes', 'Images'),
  json: 'JSON',
  javascript: 'JavaScript',
  css: 'CSS',
  plain_text: tr('Texto plano', 'Plain text'),
  fonts: tr('Fuentes', 'Fonts'),
  xml: 'XML',
  yaml: 'YAML',
  video: tr('Vídeo', 'Video'),
  audio: 'Audio',
  markdown: 'Markdown',
  documents: tr('Documentos', 'Documents'),
  binary: tr('Binarios', 'Binary'),
  serialization: tr('Serialización', 'Serialisation'),
  other: tr('Otros', 'Other')
};

export const MULTIMEDIA_LABELS = { video: tr('Vídeo', 'Video'), audio: 'Audio', images: tr('Imágenes', 'Images') };

export const CRAWL_PURPOSE_LABELS = {
  training: tr('Entrenamiento', 'Training'),
  search: tr('Búsqueda', 'Search'),
  user_action: tr('Acción de usuario', 'User action'),
  undeclared: tr('No declarado', 'Undeclared'),
  mixed_purpose: tr('Propósito mixto', 'Mixed purpose')
};

export function labelFor(labelsByKey, key) {
  return labelsByKey[key] || key.replace(/_/g, ' ');
}

export function describeLocation(code) {
  const option = LOCATION_OPTIONS.find((candidate) => candidate.code === code);
  return option ? option.label : code;
}

export function describeDateRange(code) {
  const option = DATE_RANGE_OPTIONS.find((candidate) => candidate.code === code);
  return option ? option.label.toLowerCase() : code;
}
