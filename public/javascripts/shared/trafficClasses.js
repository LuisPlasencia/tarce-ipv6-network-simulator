import { tr } from '../i18n/language.js';

export const TRAFFIC_CLASSES = [
  { id: 'human-mobile', label: tr('Humano (móvil)', 'Human (mobile)'), color: '#2F5BEA', isHuman: true, defaultPopulation: 12 },
  { id: 'human-desktop', label: tr('Humano (escritorio)', 'Human (desktop)'), color: '#7FA0F5', isHuman: true, defaultPopulation: 8 },
  { id: 'bot', label: tr('Bot clásico', 'Classic bot'), color: '#5F6B78', isHuman: false, defaultPopulation: 10 },
  { id: 'genai', label: tr('Agente GenIA', 'GenAI agent'), color: '#E4572E', isHuman: false, defaultPopulation: 8 },
  { id: 'sensor', label: tr('Sensor IoT', 'IoT sensor'), color: '#2A9D8F', isHuman: false, defaultPopulation: 15 }
];

export const TRAFFIC_CLASS_BY_ID = Object.fromEntries(
  TRAFFIC_CLASSES.map((trafficClass) => [trafficClass.id, trafficClass])
);

export function createEmptyCountByClass() {
  return Object.fromEntries(TRAFFIC_CLASSES.map((trafficClass) => [trafficClass.id, 0]));
}
