import Link from 'next/link'

export function NetworkTabs({ current }: { current: 'updates' | 'business' }) {
  const tab = (active: boolean) =>
    `px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${active ? 'text-merqt-indigo border-merqt-indigo' : 'text-merqt-text-muted border-transparent'}`
  return (
    <nav aria-label="Network" className="flex gap-1 mb-5 border-b border-merqt-border">
      <Link href="/network" className={tab(current === 'updates')}>Updates</Link>
      <Link href="/network/business" className={tab(current === 'business')}>Business connections</Link>
    </nav>
  )
}
