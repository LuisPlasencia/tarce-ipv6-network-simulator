import { createDefaultLabSettings } from '../catalog/labSettings.js';

// Settings a level starts with: the defaults, the level's own choices and what the engine must simulate
export function createLevelSettings(level) {
  const defaults = createDefaultLabSettings();
  return {
    ...defaults,
    ...structuredClone(level.settings),
    capabilities: { ...level.capabilities },
    declaredDeployments: structuredClone(level.settings.declaredDeployments || []),
    orchestrationRules: structuredClone(level.settings.orchestrationRules || [])
  };
}

// An imported experiment keeps the level's capabilities: a level never simulates more than it explains
export function mergeImportedSettings(level, importedSettings) {
  return { ...createLevelSettings(level), ...structuredClone(importedSettings), capabilities: { ...level.capabilities } };
}
