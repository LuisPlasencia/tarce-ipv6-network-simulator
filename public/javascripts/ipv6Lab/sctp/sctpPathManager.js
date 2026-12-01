import { PATH_MAXIMUM_RETRANSMISSIONS, HEARTBEAT_INTERVAL_TICKS } from './sctpCatalog.js';

export const PATH_STATUSES = { ACTIVE: 'active', STANDBY: 'standby', INACTIVE: 'inactive' };

// Multihoming: the association knows every address pair, sends data on one path and probes the others with
// HEARTBEAT. A path whose error counter passes Path.Max.Retrans becomes inactive and traffic moves to another one
export class SctpPathManager {
  constructor(paths, onEvent) {
    this.onEvent = onEvent;
    this.paths = [];
    this.primaryIndex = 0;
    this.activeIndex = 0;
    this.updatePaths(paths);
  }

  // Keeps the error counters when the network recomputes the paths after a link change
  updatePaths(paths) {
    this.paths = paths.map((path, pathIndex) => {
      const previous = this.paths[pathIndex];
      return {
        ...path,
        status: previous ? previous.status : pathIndex === 0 ? PATH_STATUSES.ACTIVE : PATH_STATUSES.STANDBY,
        errorCount: previous ? previous.errorCount : 0,
        lastHeartbeatTick: previous ? previous.lastHeartbeatTick : null,
        heartbeatSentTick: previous ? previous.heartbeatSentTick : null
      };
    });
    if (this.activeIndex >= this.paths.length) {
      this.activeIndex = 0;
    }
  }

  getActivePath() {
    return this.paths[this.activeIndex];
  }

  findAlternativeIndex() {
    return this.paths.findIndex((path, pathIndex) => pathIndex !== this.activeIndex && path.status !== PATH_STATUSES.INACTIVE);
  }

  recordTimeout(pathIndex, cause) {
    const path = this.paths[pathIndex];
    if (!path || path.status === PATH_STATUSES.INACTIVE) {
      return;
    }
    path.errorCount += 1;
    this.onEvent(`${cause} en el camino ${path.label}: contador de errores ${path.errorCount} (límite Path.Max.Retrans = ${PATH_MAXIMUM_RETRANSMISSIONS}).`, 'warning');
    if (path.errorCount <= PATH_MAXIMUM_RETRANSMISSIONS) {
      return;
    }
    path.status = PATH_STATUSES.INACTIVE;
    this.onEvent(`El camino ${path.label} supera Path.Max.Retrans y queda INACTIVO.`, 'error');
    if (pathIndex === this.activeIndex) {
      const alternativeIndex = this.findAlternativeIndex();
      if (alternativeIndex >= 0) {
        this.activeIndex = alternativeIndex;
        this.paths[alternativeIndex].status = PATH_STATUSES.ACTIVE;
        this.onEvent(`Failover: la asociación sigue por el camino ${this.paths[alternativeIndex].label} sin cerrarse.`, 'success');
      } else {
        this.onEvent('No queda ningún camino activo: la asociación espera (si fallara también Association.Max.Retrans, se cerraría).', 'error');
      }
    }
  }

  // Any acknowledgement over a path proves it works again; the primary path takes the traffic back
  recordAcknowledgement(pathIndex) {
    const path = this.paths[pathIndex];
    if (!path) {
      return;
    }
    path.errorCount = 0;
    if (path.status === PATH_STATUSES.INACTIVE) {
      path.status = PATH_STATUSES.STANDBY;
      this.onEvent(`El camino ${path.label} vuelve a responder (HEARTBEAT-ACK).`, 'success');
    }
    if (pathIndex === this.primaryIndex && this.activeIndex !== this.primaryIndex) {
      this.paths[this.activeIndex].status = PATH_STATUSES.STANDBY;
      this.activeIndex = this.primaryIndex;
      path.status = PATH_STATUSES.ACTIVE;
      this.onEvent(`El tráfico vuelve al camino ${path.label}, el primario de la asociación.`, 'success');
    }
  }

  // Paths that are not carrying data get a HEARTBEAT every interval
  findHeartbeatsDue(tick) {
    return this.paths
      .map((path, pathIndex) => ({ path, pathIndex }))
      .filter(({ path, pathIndex }) => pathIndex !== this.activeIndex && (path.lastHeartbeatTick === null || tick - path.lastHeartbeatTick >= HEARTBEAT_INTERVAL_TICKS))
      .map(({ pathIndex }) => pathIndex);
  }

  getSnapshot() {
    return this.paths.map((path, pathIndex) => ({
      label: path.label,
      nodeIds: path.nodeIds,
      linkIds: path.linkIds,
      localAddress: path.localAddress,
      remoteAddress: path.remoteAddress,
      isNetworkUp: path.isUp,
      status: path.status,
      isPrimary: pathIndex === this.primaryIndex,
      isActive: pathIndex === this.activeIndex,
      errorCount: path.errorCount,
      lastHeartbeatTick: path.lastHeartbeatTick
    }));
  }
}
