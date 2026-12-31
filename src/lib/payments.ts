// Online payments (escrow, Merqt's fee and Premium) are off until a live payment
// provider is set up. Clients pay businesses directly. To work on payments,
// set NEXT_PUBLIC_ONLINE_PAYMENTS=on where the site is built.
export const ONLINE_PAYMENTS = process.env.NEXT_PUBLIC_ONLINE_PAYMENTS === 'on'
