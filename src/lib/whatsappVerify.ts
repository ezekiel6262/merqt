// Merqt's own WhatsApp number, digits only. Businesses prove their number by
// messaging it, which costs nothing and works in every country. Verifying is
// hidden until it is set, along with WHATSAPP_APP_SECRET and
// WHATSAPP_VERIFY_TOKEN from the Meta app that receives the messages.
export const MERQT_WHATSAPP = (process.env.NEXT_PUBLIC_MERQT_WHATSAPP ?? '').replace(/\D/g, '')

export const CHECK_MINUTES = 15
// No 0, O, 1, I or L, in case someone types it.
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

export function newCode(): string {
  // 248 is the largest multiple of 31 in a byte, so every letter is as likely.
  let code = ''
  while (code.length < 8) {
    for (const byte of Array.from(crypto.getRandomValues(new Uint8Array(16)))) {
      if (byte < 248 && code.length < 8) code += LETTERS[byte % LETTERS.length]
    }
  }
  return `MQ-${code}`
}

export const findCode = (text: string) => text.toUpperCase().match(/\bMQ-[2-9A-Z]{8}\b/)?.[0] ?? null

// Says what it is for, so nobody is tricked into sending a stranger's code.
export const checkMessage = (business: string, code: string) =>
  `I run ${business.trim()} on Merqt and this is my WhatsApp number. My code: ${code}`

// WhatsApp keeps some older numbers in a different form from how they are dialled.
function plain(number: string): string {
  return number
    .replace(/^521(\d{10})$/, '52$1')
    .replace(/^549(\d{10})$/, '54$1')
    .replace(/^(55\d{2})9(\d{8})$/, '$1$2')
}
export const sameNumber = (a: string, b: string) => plain(a.replace(/\D/g, '')) === plain(b.replace(/\D/g, ''))
