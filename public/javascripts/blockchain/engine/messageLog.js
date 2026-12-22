const MAXIMUM_LOGGED_MESSAGES = 400;
const MAXIMUM_LOGGED_MAINTENANCE = 200;

const isMaintenance = (entry) => entry.category === 'maintenance';

// Last messages sent, for the inspector; older entries are discarded. Maintenance is by far the most frequent
// traffic, so it has its own quota and never pushes out the rest
export class MessageLog {
  constructor() {
    this.entries = [];
    this.maintenanceCount = 0;
    this.nextMessageId = 1;
  }

  add(entry) {
    const logged = { ...entry, messageId: this.nextMessageId++ };
    this.entries.push(logged);
    if (isMaintenance(logged)) this.maintenanceCount += 1;
    if (this.maintenanceCount > MAXIMUM_LOGGED_MAINTENANCE) {
      this.entries.splice(this.entries.findIndex(isMaintenance), 1);
      this.maintenanceCount -= 1;
    }
    if (this.entries.length - this.maintenanceCount > MAXIMUM_LOGGED_MESSAGES) {
      this.entries.splice(this.entries.findIndex((entry) => !isMaintenance(entry)), 1);
    }
    return logged;
  }

  since(messageId) {
    let firstIndex = this.entries.length;
    while (firstIndex > 0 && this.entries[firstIndex - 1].messageId > messageId) firstIndex -= 1;
    return this.entries.slice(firstIndex);
  }

  find(messageId) {
    return this.entries.find((entry) => entry.messageId === messageId) || null;
  }

  recent(count) {
    const recentIds = new Set([
      ...this.entries.filter(isMaintenance).slice(-count),
      ...this.entries.filter((entry) => !isMaintenance(entry)).slice(-count)
    ].map((entry) => entry.messageId));
    return this.entries.filter((entry) => recentIds.has(entry.messageId));
  }
}
