import { TRAFFIC_CLASSES } from '../shared/trafficClasses.js';
import { tr } from '../i18n/language.js';

function formatPercent(fraction) {
  return `${(fraction * 100).toFixed(1)} %`;
}

export function renderCalibrationPreview(listElement, calibrationProfile) {
  listElement.replaceChildren();
  const { inputs, simulation } = calibrationProfile;
  const population = simulation.populationByClass;
  const videoShares = simulation.trafficProfile.videoRequestShareByGroup;
  const populationDescription = TRAFFIC_CLASSES
    .map((trafficClass) => `${trafficClass.label}: ${population[trafficClass.id]}`)
    .join(', ');

  const lines = [
    tr(`Peticiones automatizadas medidas: ${formatPercent(inputs.automatedRequestShare)}.`, `Measured automated requests: ${formatPercent(inputs.automatedRequestShare)}.`),
    tr(`Tráfico humano desde móvil: ${formatPercent(inputs.humanMobileShare)}.`, `Human traffic from mobile: ${formatPercent(inputs.humanMobileShare)}.`),
    tr(`Población resultante (${populationDescription}). Los sensores no se calibran porque no hay datos públicos.`, `Resulting population (${populationDescription}). Sensors are not calibrated because there is no public data.`),
    tr(`Vídeo en las peticiones humanas: ${formatPercent(videoShares.human)}; en las de bots: ${formatPercent(videoShares.bot)}.`, `Video in human requests: ${formatPercent(videoShares.human)}; in bot requests: ${formatPercent(videoShares.bot)}.`)
  ];
  for (const line of lines) {
    const item = document.createElement('li');
    item.textContent = line;
    listElement.appendChild(item);
  }
}
