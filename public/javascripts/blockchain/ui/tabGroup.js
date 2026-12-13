// A tablist whose tabs can be hidden per level; selecting a tab shows its panel and hides the others
export class TabGroup {
  constructor({ tabButtonsById, panelsById, onSelected = () => {} }) {
    this.tabButtonsById = tabButtonsById;
    this.panelsById = panelsById;
    this.onSelected = onSelected;
    this.availableTabIds = Object.keys(tabButtonsById);
    this.selectedTabId = null;
    for (const [tabId, button] of Object.entries(tabButtonsById)) {
      button.addEventListener('click', () => this.select(tabId));
    }
  }

  setAvailable(tabIds) {
    this.availableTabIds = tabIds.filter((tabId) => this.tabButtonsById[tabId]);
    for (const [tabId, button] of Object.entries(this.tabButtonsById)) {
      button.hidden = !this.availableTabIds.includes(tabId);
    }
    if (!this.availableTabIds.includes(this.selectedTabId)) {
      this.select(this.availableTabIds[0]);
    }
  }

  select(tabId) {
    if (!this.availableTabIds.includes(tabId)) {
      return;
    }
    this.selectedTabId = tabId;
    for (const [candidateId, button] of Object.entries(this.tabButtonsById)) {
      button.setAttribute('aria-selected', String(candidateId === tabId));
      this.panelsById[candidateId].hidden = candidateId !== tabId;
    }
    this.onSelected(tabId);
  }
}
