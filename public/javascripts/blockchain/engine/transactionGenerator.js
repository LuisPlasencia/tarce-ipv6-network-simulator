const MINIMUM_BALANCE_TO_SPEND = 40;

// Background activity: random payments between terminals at a configurable rate (Poisson arrivals)
export class TransactionGenerator {
  constructor({ scheduler, random, walletService, wallets, terminalIds, referenceState, reservedTerminalIds = [], paymentTerminalIds = () => [], isTerminalUp = () => true }) {
    this.scheduler = scheduler;
    this.random = random;
    this.walletService = walletService;
    this.wallets = wallets;
    this.terminalIds = terminalIds;
    this.reservedTerminalIds = new Set(reservedTerminalIds);
    // Wallets of the payment the user is following: left alone, so that its balances add up at a glance
    this.paymentTerminalIds = paymentTerminalIds;
    this.isTerminalUp = isTerminalUp;
    this.referenceState = referenceState;
    this.transactionsPerMinute = 0;
    this.generation = 0;
  }

  configure(transactionsPerMinute) {
    this.transactionsPerMinute = transactionsPerMinute;
    this.generation += 1;
    this.scheduleNext(this.generation);
  }

  scheduleNext(generation) {
    if (this.transactionsPerMinute <= 0) return;
    this.scheduler.schedule(this.random.exponential(60 / this.transactionsPerMinute), () => {
      if (generation !== this.generation) return;
      this.createRandomPayment();
      this.scheduleNext(generation);
    });
  }

  createRandomPayment() {
    const state = this.referenceState();
    const followedTerminalIds = this.paymentTerminalIds();
    const terminalIds = this.terminalIds.filter((terminalId) => !followedTerminalIds.includes(terminalId));
    const senders = terminalIds.filter((terminalId) => this.isTerminalUp(terminalId) && !this.reservedTerminalIds.has(terminalId) && state.get(this.wallets.walletOf(terminalId).address).balance >= MINIMUM_BALANCE_TO_SPEND);
    if (senders.length === 0) return;
    const fromTerminalId = this.random.pick(senders);
    const toTerminalId = this.random.pick(terminalIds.filter((terminalId) => terminalId !== fromTerminalId));
    this.walletService.send({
      fromTerminalId,
      toTerminalId,
      amount: 1 + Math.floor(this.random.next() * 25),
      fee: 1 + Math.floor(this.random.next() * 4),
      kind: 'auto'
    });
  }
}
