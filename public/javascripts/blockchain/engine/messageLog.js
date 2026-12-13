const MAXIMUM_LOGGED_MESSAGES = 400;

// Last messages sent, for the inspector; older entries are discarded
export class MessageLog {
  constructor() {
    this.entries = [];
    this.nextMessageId = 1;
  }

  add(entry) {
    const logged = { ...entry, messageId: this.nextMessageId++ };
    this.entries.push(logged);
    if (this.entries.length > MAXIMUM_LOGGED_MESSAGES) {
      this.entries.shift();
    }
    return logged;
  }

  find(messageId) {
    return this.entries.find((entry) => entry.messageId === messageId) || null;
  }

  recent(count) {
    return this.entries.slice(-count);
  }
}
