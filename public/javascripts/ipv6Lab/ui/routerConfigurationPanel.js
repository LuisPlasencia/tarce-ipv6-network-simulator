import { buildRouterConfiguration } from '../inspection/routerConfiguration.js';
import { tr } from '../../i18n/language.js';

// Shows, router by router, the configuration that the slice plan turns into: typed by hand without SDN,
// or installed by the controller as OpenFlow entries when there is one
export class RouterConfigurationPanel {
  constructor({ routerSelect, outputElement, noteElement }) {
    this.routerSelect = routerSelect;
    this.outputElement = outputElement;
    this.noteElement = noteElement;
    this.definition = null;
    this.settings = null;
    this.isControllerManaged = false;
    routerSelect.addEventListener('change', () => this.render());
  }

  setDefinition(definition) {
    const previousRouterId = this.routerSelect.value;
    this.definition = definition;
    const routers = definition.nodes.filter((node) => node.type === 'router');
    this.routerSelect.replaceChildren(
      ...routers.map((router) => {
        const option = document.createElement('option');
        option.value = router.id;
        option.textContent = router.label;
        return option;
      })
    );
    if (routers.some((router) => router.id === previousRouterId)) {
      this.routerSelect.value = previousRouterId;
    }
    this.render();
  }

  update({ settings, isControllerManaged }) {
    this.settings = settings;
    this.isControllerManaged = isControllerManaged;
    this.render();
  }

  render() {
    if (!this.definition || !this.settings) {
      return;
    }
    const router = this.definition.nodes.find((node) => node.id === this.routerSelect.value);
    if (!router) {
      this.outputElement.textContent = '';
      return;
    }
    this.outputElement.textContent = buildRouterConfiguration({
      router,
      definition: this.definition,
      settings: this.settings,
      isControllerManaged: this.isControllerManaged
    }).join('\n');
    this.noteElement.textContent = this.isControllerManaged
      ? tr('El controlador SDN calcula estas entradas y las envía a todos los routers a la vez; nadie las escribe a mano.', 'The SDN controller computes these entries and sends them to every router at once; nobody writes them by hand.')
      : tr('Sin controlador, esto se escribe a mano en cada router y hay que repetirlo en todos con cada cambio.', 'Without a controller, this is written by hand on each router and must be repeated on all of them with every change.');
  }
}
