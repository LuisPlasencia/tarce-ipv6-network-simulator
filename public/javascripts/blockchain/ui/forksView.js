import { tr } from '../../i18n/language.js';
import { createStatTile } from './domHelpers.js';
import { formatNumber, formatPercent } from './blockchainFormat.js';
import { renderIntervalHistogram } from './intervalHistogram.js';

// Forks: how many blocks are wasted, how that matches 1 − e^(−τ/T), and how random the block times are
export class ForksView {
  constructor({ tilesElement, histogramElement }) {
    this.tilesElement = tilesElement;
    this.histogramElement = histogramElement;
  }

  render(snapshot) {
    const forks = snapshot.ledger.forks;
    const measuredShare = forks.minedBlocks > 0 ? forks.staleBlocks / forks.minedBlocks : null;
    this.tilesElement.replaceChildren(
      createStatTile(tr('Bloques minados', 'Blocks mined'), String(forks.minedBlocks), tr(`${forks.minedBlocks - forks.staleBlocks} en la cadena`, `${forks.minedBlocks - forks.staleBlocks} on the chain`)),
      createStatTile(tr('Bloques huérfanos', 'Stale blocks'), String(forks.staleBlocks), measuredShare === null ? '' : tr(`${formatPercent(measuredShare, 1)} de los minados`, `${formatPercent(measuredShare, 1)} of those mined`)),
      createStatTile(tr('Predicción 1 − e^(−τ/T)', 'Prediction 1 − e^(−τ/T)'), forks.expectedStaleShare === null ? '—' : formatPercent(forks.expectedStaleShare, 1)),
      createStatTile(tr('τ: retardo medio de un bloque', 'τ: mean block delay'), forks.meanDelaySeconds === null ? '—' : `${formatNumber(forks.meanDelaySeconds * 1000, 0)} ms`, tr(`latencia de enlaces ×${snapshot.latencyScale}`, `link latency ×${snapshot.latencyScale}`)),
      createStatTile(tr('T: tiempo medio entre bloques', 'T: mean time between blocks'), forks.meanBlockSeconds === null ? '—' : `${formatNumber(forks.meanBlockSeconds, 1)} s`),
      createStatTile(tr('Reorganizaciones', 'Reorganizations'), String(forks.reorgCount), tr(`la más profunda: ${forks.deepestReorg}`, `deepest: ${forks.deepestReorg}`))
    );
    // Redrawn only when a new block arrives, so that hovering a bar is not interrupted
    const signature = `${forks.intervals.length}|${forks.intervals[forks.intervals.length - 1]}`;
    if (signature !== this.histogramSignature) {
      this.histogramSignature = signature;
      renderIntervalHistogram(this.histogramElement, forks.intervals, forks.meanBlockSeconds);
    }
  }
}
