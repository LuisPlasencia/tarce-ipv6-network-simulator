const FLIGHT_MS = 1100;

// A sealed block travels from the terminal of its miner to its place in the chain lane
export class BlockFlight {
  constructor({ stageElement, topologyView, graphElement, findChainCard }) {
    this.stageElement = stageElement;
    this.topologyView = topologyView;
    this.graphElement = graphElement;
    this.findChainCard = findChainCard;
    this.prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // Nothing flies while the graph is hidden or shrunk to the floating thumbnail
  launch({ hash, height, minerPeerId }, color) {
    const card = this.findChainCard(hash);
    const graphBounds = this.graphElement.getBoundingClientRect();
    const origin = this.topologyView.getRenderedNodePosition(minerPeerId);
    if (this.prefersReducedMotion || !card || !origin || graphBounds.width === 0 || this.stageElement.classList.contains('is-floating')) return;
    const stageBounds = this.stageElement.getBoundingClientRect();
    const cardBounds = card.getBoundingClientRect();
    const start = { x: graphBounds.left - stageBounds.left + origin.x, y: graphBounds.top - stageBounds.top + origin.y };
    const end = { x: cardBounds.left - stageBounds.left + cardBounds.width / 2, y: cardBounds.top - stageBounds.top + cardBounds.height / 2 };
    const block = document.createElement('span');
    block.className = 'block-flight';
    block.textContent = `#${height}`;
    block.style.setProperty('--miner-color', color);
    this.stageElement.appendChild(block);
    const placeAt = ({ x, y }, scale) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
    block.animate([
      { transform: placeAt(start, 0.4), opacity: 0 },
      { transform: placeAt(start, 1.3), opacity: 1, offset: 0.25 },
      { transform: placeAt(end, 1), opacity: 1, offset: 0.9 },
      { transform: placeAt(end, 0.8), opacity: 0 }
    ], { duration: FLIGHT_MS, easing: 'ease-in-out' }).finished.finally(() => block.remove());
  }
}
