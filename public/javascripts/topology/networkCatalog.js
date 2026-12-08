import { tr } from '../i18n/language.js';

export const ACCESS_TECHNOLOGIES = {
  ftth: {
    label: 'FTTH',
    defaultHostedClasses: ['human-desktop'],
    linkDefaults: { latencyMs: 4, bandwidthMbps: 1000, lossRate: 0.0005 }
  },
  '5g': {
    label: '5G',
    defaultHostedClasses: ['human-mobile'],
    linkDefaults: { latencyMs: 15, bandwidthMbps: 300, lossRate: 0.005 }
  },
  wifi: {
    label: 'WiFi',
    defaultHostedClasses: ['human-mobile', 'human-desktop'],
    linkDefaults: { latencyMs: 6, bandwidthMbps: 200, lossRate: 0.002 }
  },
  lpwan: {
    label: 'LPWAN',
    defaultHostedClasses: ['sensor'],
    linkDefaults: { latencyMs: 40, bandwidthMbps: 0.25, lossRate: 0.02 }
  },
  datacenter: {
    label: tr('Centro de datos', 'Data centre'),
    defaultHostedClasses: ['bot', 'genai'],
    linkDefaults: { latencyMs: 2, bandwidthMbps: 10000, lossRate: 0.0001 }
  }
};

export const DEFAULT_ACCESS_TECHNOLOGY = 'ftth';

export const CORE_LINK_DEFAULTS = { latencyMs: 8, bandwidthMbps: 10000, lossRate: 0.0001 };

export const SERVER_SERVICES = {
  web: { label: tr('Servidor web', 'Web server'), usedBy: tr('humanos y bots', 'humans and bots') },
  social: { label: tr('Red social', 'Social network'), usedBy: tr('humanos, bots y agentes GenIA', 'humans, bots and GenAI agents') },
  iot: { label: tr('Plataforma IoT', 'IoT platform'), usedBy: tr('sensores', 'sensors') },
  video: { label: tr('Plataforma de vídeo', 'Video platform'), usedBy: tr('humanos y bots', 'humans and bots') }
};

export const DEFAULT_SERVER_SERVICE = 'web';

export const NODE_TYPES = {
  router: { label: 'Router' },
  access: { label: tr('Red de acceso', 'Access network') },
  server: { label: tr('Servidor', 'Server') }
};
