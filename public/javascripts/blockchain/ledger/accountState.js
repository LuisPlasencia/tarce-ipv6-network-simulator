import { TRANSACTION_REJECTIONS } from './transaction.js';

// Account model: each address has a balance and a nonce (how many transactions it has had confirmed)
export class AccountState {
  constructor(accountByAddress = new Map()) {
    this.accountByAddress = accountByAddress;
  }

  static genesis(addresses, balance) {
    return new AccountState(new Map(addresses.map((address) => [address, { balance, nonce: 0 }])));
  }

  clone() {
    return new AccountState(new Map([...this.accountByAddress].map(([address, account]) => [address, { ...account }])));
  }

  get(address) {
    return this.accountByAddress.get(address) || { balance: 0, nonce: 0 };
  }

  // null when the transaction can be applied now; otherwise the reason
  check(transaction) {
    const sender = this.get(transaction.from);
    if (transaction.nonce < sender.nonce) return TRANSACTION_REJECTIONS.NONCE_USED;
    if (transaction.nonce > sender.nonce) return TRANSACTION_REJECTIONS.NONCE_GAP;
    if (sender.balance < transaction.amount + transaction.fee) return TRANSACTION_REJECTIONS.FUNDS;
    return null;
  }

  apply(transaction) {
    const sender = { ...this.get(transaction.from) };
    sender.balance -= transaction.amount + transaction.fee;
    sender.nonce += 1;
    this.accountByAddress.set(transaction.from, sender);
    this.credit(transaction.to, transaction.amount);
  }

  credit(address, amount) {
    const account = { ...this.get(address) };
    account.balance += amount;
    this.accountByAddress.set(address, account);
  }
}
