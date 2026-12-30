const FILLER = new Set(['the', 'and', 'of', 'ltd', 'limited', 'nigeria', 'nig', 'enterprise', 'enterprises', 'company', 'co', 'global', 'services', 'ventures'])

function words(name: string) {
  const all = name.toLowerCase().normalize('NFKD').replace(/['’]/g, '').split(new RegExp('[^\\p{L}\\p{N}]+', 'u')).filter(Boolean)
  const distinctive = all.filter((w) => !FILLER.has(w))
  return new Set(distinctive.length > 0 ? distinctive : all)
}

// Whether a Google Maps listing plausibly is this business, so nobody gets
// the badge by picking an unrelated place. Every distinctive word of the
// shorter name has to appear in the longer one.
export function placeNameMatches(businessName: string, placeName: string): boolean {
  const [a, b] = [words(businessName), words(placeName)].sort((x, y) => x.size - y.size)
  return a.size > 0 && Array.from(a).every((w) => b.has(w))
}
