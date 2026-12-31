// Merqt's fee on orders paid through Merqt, taken from the seller's share.
// The database sets the real fee on each order (merqt-escrow-fee-migration.sql);
// this shows sellers the same amount beforehand.
export const ESCROW_FEE_LABEL = '5% + ₦100'

export function escrowFee(total: number) {
  return Math.min(Math.round(total * 5 + 10000) / 100, total)
}

export function sellerShare(total: number, fee: number) {
  return Math.round((total - fee) * 100) / 100
}
