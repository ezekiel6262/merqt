export const EMAIL_TOPICS = ['messages', 'orders', 'matches'] as const
export type EmailTopic = (typeof EMAIL_TOPICS)[number]

export const TOPIC_LABELS: Record<EmailTopic, { title: string; hint: string }> = {
  messages: { title: 'Messages', hint: 'When someone messages you or answers your request, and you haven’t read it yet.' },
  orders: { title: 'Orders and offers', hint: 'New orders, offers, payments, deliveries and disputes.' },
  matches: { title: 'Business matches', hint: 'When a business could supply you or buy from you. At most one a day.' },
}

export type EmailAlert = {
  id: string
  topic: EmailTopic
  type: string
  actor_name: string
  link: string
  unsubscribe_token: string
}

const SITE = 'https://merqt.com'

const COPY: Record<string, (who: string) => { subject: string; body: string; button: string }> = {
  message: (w) => ({ subject: `New message from ${w}`, body: `${w} sent you a message on Merqt.`, button: 'Read message' }),
  request_response: (w) => ({ subject: `${w} can help with your request`, body: `${w} answered the request you posted on Merqt.`, button: 'See their reply' }),
  order_new: (w) => ({ subject: `New order from ${w}`, body: `${w} placed an order with you. Reply soon so they know it’s in hand.`, button: 'View order' }),
  payment_released: (w) => ({ subject: `${w} released your payment`, body: `${w} released the payment for their order.`, button: 'View order' }),
  order_confirmed: (w) => ({ subject: `${w} confirmed your order`, body: `${w} confirmed your order.`, button: 'View order' }),
  order_accepted: (w) => ({ subject: `${w} accepted your booking`, body: `${w} accepted your booking.`, button: 'View booking' }),
  order_dispatched: (w) => ({ subject: `Your order from ${w} is on its way`, body: `${w} sent out your order.`, button: 'View order' }),
  order_delivered: (w) => ({ subject: `Your order from ${w} was marked delivered`, body: `${w} marked your order as delivered. If it arrived, confirm it on Merqt. If not, report a problem there.`, button: 'View order' }),
  order_completed: (w) => ({ subject: `${w} marked your booking as done`, body: `${w} marked your booking as done. If the work was finished, confirm it on Merqt. If not, report a problem there.`, button: 'View booking' }),
  order_cancelled: (w) => ({ subject: `Your order with ${w} was cancelled`, body: `Your order with ${w} was cancelled. You can see the reason on Merqt.`, button: 'View order' }),
  refund_needed: (w) => ({ subject: `Refund needed for ${w}`, body: `${w} paid for an order through Merqt and it was cancelled. Refund them in Paystack, then mark it done on Merqt.`, button: 'See refunds' }),
  refund_sent: (w) => ({ subject: `Your refund has been sent`, body: `Merqt sent your refund for the cancelled order with ${w}. Your bank may take a few days to show it.`, button: 'View order' }),
  dispute_reported: (w) => ({ subject: `${w} reported a problem with an order`, body: `${w} reported a problem with their order. Merqt will look into it.`, button: 'View order' }),
  dispute_resolved: (w) => ({ subject: `Problem with ${w} marked as resolved`, body: `Merqt marked the problem on your order with ${w} as resolved.`, button: 'View order' }),
  offer_new: (w) => ({ subject: `New offer from ${w}`, body: `${w} made you an offer.`, button: 'View offer' }),
  offer_accepted: (w) => ({ subject: `${w} accepted your offer`, body: `${w} accepted your offer. You can now place the order at that price.`, button: 'Place order' }),
  offer_declined: (w) => ({ subject: `${w} declined your offer`, body: `${w} declined your offer.`, button: 'View offer' }),
  project_confirmation: (w) => ({ subject: `Did ${w} do this work for you?`, body: `${w} named you as the client on a project. Confirm it if it happened, or say it didn’t.`, button: 'Review project' }),
  business_match: (w) => ({ subject: `${w} could be a good match for your business`, body: `${w} offers or needs something that fits what you posted on Merqt.`, button: 'See match' }),
}

// Names are typed by other people. Mail apps turn anything like "site.com"
// into a link, so break those up as well as escaping the HTML.
export function safeName(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/https?:\/\/|www\./gi, '').replace(/(\S)[.@/](?=\S)/g, '$1 ').replace(/\s+/g, ' ').trim()
  return clean.length > 50 ? `${clean.slice(0, 49).trim()}…` : clean || 'Someone'
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function unsubscribeUrls(alert: EmailAlert) {
  const query = `t=${alert.unsubscribe_token}&topic=${alert.topic}`
  return { page: `${SITE}/unsubscribe?${query}`, oneClick: `${SITE}/api/emails/unsubscribe?${query}` }
}

export function renderAlert(alert: EmailAlert): { subject: string; html: string; text: string } | null {
  const copy = COPY[alert.type]?.(safeName(alert.actor_name))
  if (!copy) return null
  const url = `${SITE}${alert.link}`
  const off = unsubscribeUrls(alert).page
  const reason = `You’re getting this because email alerts are on for your Merqt account.`

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(copy.subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#fbf4ec;font-family:Arial,Helvetica,sans-serif;color:#1f1a14">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">
<tr><td style="padding:0 0 16px;font-size:20px;font-weight:bold;color:#2b457d">merqt</td></tr>
<tr><td style="background:#ffffff;border:1px solid #d6cbbf;border-radius:6px;padding:24px">
<h1 style="margin:0 0 12px;font-size:19px;line-height:1.35">${escapeHtml(copy.subject)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.5">${escapeHtml(copy.body)}</p>
<a href="${escapeHtml(url)}" style="display:inline-block;background:#2b457d;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:12px 20px;border-radius:4px">${escapeHtml(copy.button)}</a>
</td></tr>
<tr><td style="padding:16px 0 0;font-size:12px;line-height:1.5;color:#6b635b">${reason} <a href="${escapeHtml(off)}" style="color:#6b635b">Turn off ${TOPIC_LABELS[alert.topic].title.toLowerCase()} emails</a>. Merqt never asks for your password or card details by email.</td></tr>
</table></td></tr></table></body></html>`
  const text = `${copy.body}\n\n${copy.button}: ${url}\n\n${reason}\nTurn off ${TOPIC_LABELS[alert.topic].title.toLowerCase()} emails: ${off}\n`
  return { subject: copy.subject, html, text }
}
