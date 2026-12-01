// Shows only what the current level teaches: side tabs, observatory tabs and every element marked with
// data-lab-feature. Hidden tabs keep their panels hidden too
export function applyLevelVisibility(level, { sideTabButtonsByMode, observatoryTabButtonsByMode, root }) {
  for (const [mode, button] of Object.entries(sideTabButtonsByMode)) {
    button.hidden = !level.sideTabs.includes(mode);
  }
  for (const [mode, button] of Object.entries(observatoryTabButtonsByMode)) {
    button.hidden = !level.observatoryTabs.includes(mode);
  }
  for (const element of root.querySelectorAll('[data-lab-feature]')) {
    element.hidden = !level.features.includes(element.dataset.labFeature);
  }
}
