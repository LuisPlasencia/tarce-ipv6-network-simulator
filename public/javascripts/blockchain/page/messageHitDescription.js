import { tr } from '../../i18n/language.js';
import { MESSAGE_TYPES, CATEGORY_COLORS, CATEGORY_LABELS } from '../network/messageCatalog.js';
import { formatBytes } from '../ui/blockchainFormat.js';

const CONTROL_CATEGORIES = new Set(['maintenance', 'lookup', 'membership', 'transport']);

// Card of a message caught on the frozen graph; the button opens its layers in the Messages tab
export function describeMessageHit({ transmission, hopIndex }) {
  const definition = MESSAGE_TYPES[transmission.type];
  const node = transmission.nodePath[Math.min(hopIndex ?? 0, transmission.nodePath.length - 1)];
  const nextNode = transmission.nodePath[Math.min((hopIndex ?? 0) + 1, transmission.nodePath.length - 1)];
  return {
    title: transmission.type,
    color: CATEGORY_COLORS[transmission.category],
    plane: CONTROL_CATEGORIES.has(transmission.category) ? 'control' : 'data',
    rows: [
      [tr('De → a', 'From → to'), `${transmission.fromPeerId} → ${transmission.toPeerId}`],
      [tr('Ahora', 'Now'), `${node} → ${nextNode}`],
      [tr('Tipo', 'Kind'), CATEGORY_LABELS[transmission.category]],
      [tr('Tamaño', 'Size'), formatBytes(transmission.bytes)],
      [tr('Para qué', 'What for'), definition?.purpose || ''],
      [tr('Ruta IPv6', 'IPv6 route'), transmission.nodePath.join(' → ')]
    ],
    messageId: transmission.messageId,
    detailsLabel: tr('Ver sus capas (IPv6, UDP, QUIC…)', 'See its layers (IPv6, UDP, QUIC…)')
  };
}
