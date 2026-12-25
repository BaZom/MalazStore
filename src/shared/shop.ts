// The shop's details printed on receipts (receipts, owner 2026-12-26, decisions 2–3), kept in one place.
// An empty address or phone is simply not printed.

export const SHOP = {
  name: 'ملاذ ستور',
  // TODO(owner): the shop's address and phone — still to come from the owner.
  address: '',
  phone: '',
  // TODO(owner): confirm the return rule printed at the bottom of every receipt.
  footer: 'الاسترجاع أو الاستبدال خلال 14 يوم بالإيصال وكرتونة المنتج',
} as const;
