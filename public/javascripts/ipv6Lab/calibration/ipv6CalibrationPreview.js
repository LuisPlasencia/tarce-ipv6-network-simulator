function formatPercent(fraction) {
  return `${(fraction * 100).toFixed(1)} %`;
}

export function renderIpv6CalibrationPreview(listElement, calibrationProfile) {
  listElement.replaceChildren();
  const { mobileVideoByteShare, automatedRequestShare, humanMobileShare } = calibrationProfile.inputs;
  const lines = [
    Number.isFinite(mobileVideoByteShare)
      ? `Vídeo en las redes 5G: ${formatPercent(mobileVideoByteShare)} de los bytes de cada acceso (Ericsson).`
      : 'Vídeo en las redes 5G: sin dato de Ericsson, se mantiene el reparto del ejemplo.',
    automatedRequestShare !== null
      ? `JSON/texto aumentado por las peticiones automatizadas (${formatPercent(automatedRequestShare)} según Radar).`
      : 'JSON/texto: sin dato de bots en Radar, se mantiene el reparto del ejemplo.',
    humanMobileShare !== null
      ? `Reparto entre accesos radio (5G y WiFi) y cableados (FTTH y xDSL): ${formatPercent(humanMobileShare)} radio, aproximado con el tráfico humano desde móvil.`
      : 'Reparto entre accesos radio y cableados: sin dato de dispositivos, se mantiene.',
    'El tráfico total ofrecido de la red no cambia; solo cambia cómo se reparte.'
  ];
  for (const line of lines) {
    const item = document.createElement('li');
    item.textContent = line;
    listElement.appendChild(item);
  }
}
