import { SliceStrip } from '../ui/sliceStrip.js';
import { ResourceOccupancyPanel } from '../ui/resourceOccupancyPanel.js';
import { RESOURCE_KINDS, buildResourceView, findBusiestLinkId } from '../inspection/resourceOccupancyView.js';

// Slice cards and the reserved/occupied panel under the graph, for the link or access the user picked
// (the busiest link by default)
export class SliceInsightController {
  constructor({ cardsContainer, modeElement, occupancyContainer, stage, getDefinition, canFocus }) {
    this.stage = stage;
    this.getDefinition = getDefinition;
    this.canFocus = canFocus;
    this.focusedResource = null;
    this.latestSnapshot = null;
    this.sliceStrip = new SliceStrip({ cardsContainer, modeElement, onHighlightChange: (sliceId) => stage.setEmphasizedSlice(sliceId) });
    this.occupancyPanel = new ResourceOccupancyPanel(occupancyContainer);
    stage.topologyView.onLinkTap((linkId) => this.focus({ kind: RESOURCE_KINDS.LINK, id: linkId }));
    stage.topologyView.onNodeTap((nodeId) => {
      const node = this.getDefinition().nodes.find((candidate) => candidate.id === nodeId);
      if (node && node.type === 'access') {
        this.focus({ kind: RESOURCE_KINDS.ACCESS, id: nodeId });
      }
    });
  }

  focus(resource) {
    if (!this.canFocus() || this.stage.isPointerOnPacket()) {
      return;
    }
    this.focusedResource = resource;
    this.render();
  }

  update(snapshot) {
    this.latestSnapshot = snapshot;
    this.render();
  }

  render() {
    if (!this.latestSnapshot || !this.canFocus()) {
      return;
    }
    const definition = this.getDefinition();
    const resource = this.focusedResource || { kind: RESOURCE_KINDS.LINK, id: findBusiestLinkId(this.latestSnapshot) };
    const focusView = buildResourceView({
      resource,
      snapshot: this.latestSnapshot,
      nodesById: new Map(definition.nodes.map((node) => [node.id, node])),
      linksById: new Map(definition.links.map((link) => [link.id, link]))
    });
    this.sliceStrip.update({ snapshot: this.latestSnapshot, focusView });
    this.occupancyPanel.render(focusView);
    this.stage.highlightElement(focusView ? focusView.id : null);
  }

  reset() {
    this.focusedResource = null;
    this.latestSnapshot = null;
  }
}
