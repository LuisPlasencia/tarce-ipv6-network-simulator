import { EventQueue } from '../../simulation/eventQueue.js';

// Discrete-event clock: callbacks run in time order; equal times keep their scheduling order
export class Scheduler {
  constructor() {
    this.queue = new EventQueue();
    this.currentTime = 0;
  }

  now() {
    return this.currentTime;
  }

  schedule(delaySeconds, callback) {
    this.queue.push(this.currentTime + Math.max(0, delaySeconds), { callback });
  }

  scheduleAt(time, callback) {
    this.queue.push(Math.max(time, this.currentTime), { callback });
  }

  nextEventTime() {
    return this.queue.isEmpty() ? Infinity : this.queue.peekTime();
  }

  // Runs every event up to targetTime; beforeEvent lets real-time work (actual hashing) happen between events
  advanceTo(targetTime, beforeEvent = null) {
    for (;;) {
      const nextTime = Math.min(this.nextEventTime(), targetTime);
      if (beforeEvent) {
        beforeEvent(this.currentTime, nextTime);
      }
      if (this.nextEventTime() > targetTime) {
        break;
      }
      const event = this.queue.pop();
      this.currentTime = event.time;
      event.callback();
    }
    this.currentTime = targetTime;
  }
}
