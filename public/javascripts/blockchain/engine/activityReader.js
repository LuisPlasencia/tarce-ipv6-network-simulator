// Reads what has happened since the last time it was asked, tagged with the payment stage it belongs to and
// already filtered
export class ActivityReader {
  constructor(engine, messageFilter) {
    this.engine = engine;
    this.messageFilter = messageFilter;
    this.lastMessageId = 0;
    this.lastEventId = 0;
  }

  tagMessage(message) {
    return { ...message, paymentStage: this.engine.paymentFollower?.stageOfMessage(message) ?? null, flow: this.messageFilter.flowOf(message) };
  }

  tagEvent(event) {
    return { ...event, paymentStage: this.engine.paymentFollower?.stageOfEvent(event) ?? null };
  }

  readTransmissions(limit) {
    return this.engine.drainTransmissions()
      .map((transmission) => this.tagMessage(transmission))
      .filter((transmission) => this.messageFilter.acceptsMessage(transmission))
      .slice(0, limit);
  }

  readActivity() {
    const messages = this.engine.peerNetwork.log.since(this.lastMessageId);
    const events = this.engine.events.filter((event) => event.eventId > this.lastEventId);
    if (messages.length > 0) this.lastMessageId = messages[messages.length - 1].messageId;
    if (events.length > 0) this.lastEventId = events[events.length - 1].eventId;
    return {
      messages: messages.map((message) => this.tagMessage(message)).filter((message) => this.messageFilter.acceptsMessage(message)),
      events: events.map((event) => this.tagEvent(event)).filter((event) => this.messageFilter.acceptsEvent(event))
    };
  }
}
