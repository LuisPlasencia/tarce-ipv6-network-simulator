import { DeploymentManager } from '../ui/deploymentManager.js';
import { ManifestEditor } from '../ui/manifestEditor.js';
import { RuleBuilder } from '../ui/ruleBuilder.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';

// Side tab "Contenedores" of level 5: deploy by hand, as YAML manifests or through rules. The first two edit
// the same declared state (settings.declaredDeployments); rules go to settings.orchestrationRules
export class ContainersTab {
  constructor({ elements, onDeclaredDeploymentsChange, onRulesChange }) {
    this.deploymentManager = new DeploymentManager({
      formContainer: elements.deploymentForm,
      listContainer: elements.deploymentList,
      onChange: onDeclaredDeploymentsChange
    });
    this.manifestEditor = new ManifestEditor({
      textArea: elements.manifestText,
      applyButton: elements.manifestApplyButton,
      reloadButton: elements.manifestReloadButton,
      errorList: elements.manifestErrors,
      statusElement: elements.manifestStatus,
      onApply: onDeclaredDeploymentsChange
    });
    this.ruleBuilder = new RuleBuilder({
      listContainer: elements.ruleList,
      addButton: elements.ruleAddButton,
      eventsList: elements.ruleEvents,
      onChange: onRulesChange
    });
    this.definition = null;
    this.declaredSignature = null;
    this.rulesSignature = null;
    this.planSignature = null;
  }

  setDefinition(definition) {
    this.definition = definition;
    const routers = definition.nodes.filter((node) => node.type === 'router');
    this.deploymentManager.setRouters(routers);
    this.manifestEditor.setRouterIds(routers.map((router) => router.id));
    this.planSignature = null;
  }

  // Each editor only re-renders when its own part of the settings changed, so typing is not interrupted
  showSettings(settings) {
    const declaredSignature = JSON.stringify(settings.declaredDeployments);
    if (declaredSignature !== this.declaredSignature) {
      this.declaredSignature = declaredSignature;
      this.deploymentManager.showDeclared(settings.declaredDeployments);
      this.manifestEditor.showDeclared(settings.declaredDeployments);
    }
    const planSignature = JSON.stringify(settings.slicePlan);
    if (this.definition && planSignature !== this.planSignature) {
      this.planSignature = planSignature;
      const labelsById = new Map(this.definition.nodes.map((node) => [node.id, node.label]));
      this.ruleBuilder.setContext({
        routers: this.definition.nodes.filter((node) => node.type === 'router'),
        links: this.definition.links.map((link) => ({ id: link.id, label: `${labelsById.get(link.source)} – ${labelsById.get(link.target)}` })),
        slices: getSlicePlanView(settings.slicePlan).slices
      });
      this.rulesSignature = null;
    }
    const rulesSignature = JSON.stringify(settings.orchestrationRules);
    if (rulesSignature !== this.rulesSignature) {
      this.rulesSignature = rulesSignature;
      this.ruleBuilder.showRules(settings.orchestrationRules);
    }
  }

  updateSnapshot(snapshot) {
    this.deploymentManager.updateLiveState(snapshot.cluster);
    this.ruleBuilder.updateLiveState(snapshot.rules);
  }
}
