import { tr } from '../../i18n/language.js';

function formatPercent(fraction) {
  return `${(fraction * 100).toFixed(1)} %`;
}

export function renderIpv6CalibrationPreview(listElement, calibrationProfile) {
  listElement.replaceChildren();
  const { mobileVideoByteShare, automatedRequestShare, humanMobileShare } = calibrationProfile.inputs;
  const lines = [
    Number.isFinite(mobileVideoByteShare)
      ? tr(`Vídeo en las redes 5G: ${formatPercent(mobileVideoByteShare)} de los bytes de cada acceso (Ericsson).`, `Video in the 5G networks: ${formatPercent(mobileVideoByteShare)} of the bytes of each access (Ericsson).`)
      : tr('Vídeo en las redes 5G: sin dato de Ericsson, se mantiene el reparto del ejemplo.', 'Video in the 5G networks: no Ericsson figure, the sample split is kept.'),
    automatedRequestShare !== null
      ? tr(`JSON/texto aumentado por las peticiones automatizadas (${formatPercent(automatedRequestShare)} según Radar).`, `JSON/text increased by automated requests (${formatPercent(automatedRequestShare)} according to Radar).`)
      : tr('JSON/texto: sin dato de bots en Radar, se mantiene el reparto del ejemplo.', 'JSON/text: no bot figure from Radar, the sample split is kept.'),
    humanMobileShare !== null
      ? tr(`Reparto entre accesos radio (5G y WiFi) y cableados (FTTH y xDSL): ${formatPercent(humanMobileShare)} radio, aproximado con el tráfico humano desde móvil.`, `Split between radio (5G and WiFi) and wired (FTTH and xDSL) access: ${formatPercent(humanMobileShare)} radio, approximated by human traffic from mobile.`)
      : tr('Reparto entre accesos radio y cableados: sin dato de dispositivos, se mantiene.', 'Split between radio and wired access: no device figure, it is kept.'),
    tr('El tráfico total ofrecido de la red no cambia; solo cambia cómo se reparte.', 'The total offered traffic of the network does not change; only how it is split.')
  ];
  for (const line of lines) {
    const item = document.createElement('li');
    item.textContent = line;
    listElement.appendChild(item);
  }
}
