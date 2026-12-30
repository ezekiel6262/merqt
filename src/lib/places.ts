import { haversineKm } from './geo'

type Point = { lat: number; lng: number }

// Where people say they are, not official LGA names. Coordinates are rough
// centres, good enough for "near me" but never shown as an address. The
// first area in each state is its capital and stands in for the whole state.
// People can also type an area that isn't listed.
export const PLACES: Record<string, Record<string, [number, number]>> = {
  Abia: { Umuahia: [5.53, 7.49], Aba: [5.11, 7.37], Ohafia: [5.62, 7.83] },
  Adamawa: { Yola: [9.21, 12.48], Mubi: [10.27, 13.26], Numan: [9.46, 12.03] },
  'Akwa Ibom': { Uyo: [5.03, 7.93], Eket: [4.64, 7.92], 'Ikot Ekpene': [5.18, 7.71], Oron: [4.8, 8.24] },
  Anambra: { Awka: [6.21, 7.07], Onitsha: [6.15, 6.79], Nnewi: [6.02, 6.91], Ekwulobia: [6.02, 7.08] },
  Bauchi: { Bauchi: [10.31, 9.84], Azare: [11.68, 10.19], Misau: [11.31, 10.47] },
  Bayelsa: { Yenagoa: [4.92, 6.26], Ogbia: [4.69, 6.32], Brass: [4.31, 6.24] },
  Benue: { Makurdi: [7.73, 8.52], Gboko: [7.32, 9.0], Otukpo: [7.19, 8.13] },
  Borno: { Maiduguri: [11.85, 13.16], Biu: [10.61, 12.19] },
  'Cross River': { Calabar: [4.96, 8.33], Ikom: [5.96, 8.71], Ogoja: [6.66, 8.8] },
  Delta: { Asaba: [6.2, 6.73], Warri: [5.52, 5.75], Effurun: [5.55, 5.78], Ughelli: [5.49, 6.0], Sapele: [5.89, 5.68], Agbor: [6.25, 6.19] },
  Ebonyi: { Abakaliki: [6.32, 8.11], Afikpo: [5.89, 7.94] },
  Edo: { 'Benin City': [6.34, 5.62], Ekpoma: [6.74, 6.14], Auchi: [7.07, 6.27] },
  Ekiti: { 'Ado-Ekiti': [7.62, 5.22], 'Ikere-Ekiti': [7.49, 5.23], 'Ijero-Ekiti': [7.81, 5.07] },
  Enugu: { Enugu: [6.45, 7.51], Nsukka: [6.86, 7.39], 'Oji River': [6.27, 7.27] },
  'Abuja (FCT)': {
    'Abuja Central': [9.06, 7.49], Garki: [9.03, 7.49], Wuse: [9.08, 7.47], Maitama: [9.09, 7.5], Asokoro: [9.04, 7.52],
    Gwarinpa: [9.11, 7.41], Utako: [9.07, 7.44], Jabi: [9.06, 7.42], Lugbe: [8.98, 7.37], Kubwa: [9.16, 7.33], Karu: [9.02, 7.57],
    Nyanya: [9.03, 7.58], Bwari: [9.28, 7.38], Gwagwalada: [8.94, 7.08], Kuje: [8.88, 7.23],
  },
  Gombe: { Gombe: [10.29, 11.17], Kaltungo: [9.81, 11.31] },
  Imo: { Owerri: [5.48, 7.03], Orlu: [5.8, 7.04], Okigwe: [5.83, 7.35] },
  Jigawa: { Dutse: [11.76, 9.34], Hadejia: [12.45, 10.04], Gumel: [12.63, 9.39] },
  Kaduna: { Kaduna: [10.52, 7.44], Zaria: [11.07, 7.7], Kafanchan: [9.58, 8.29] },
  Kano: { Kano: [12.0, 8.52], Wudil: [11.81, 8.84], Bichi: [12.23, 8.24] },
  Katsina: { Katsina: [12.99, 7.6], Funtua: [11.52, 7.31], Daura: [13.03, 8.32], Malumfashi: [11.79, 7.62] },
  Kebbi: { 'Birnin Kebbi': [12.45, 4.2], Argungu: [12.74, 4.53], Yauri: [10.78, 4.81] },
  Kogi: { Lokoja: [7.8, 6.74], Okene: [7.55, 6.24], Idah: [7.11, 6.73], Kabba: [7.83, 6.07] },
  Kwara: { Ilorin: [8.5, 4.55], Offa: [8.15, 4.72], 'Omu-Aran': [8.14, 5.1] },
  Lagos: {
    Ikeja: [6.6, 3.35], Yaba: [6.51, 3.38], Surulere: [6.5, 3.35], 'Lagos Island': [6.455, 3.395], 'Victoria Island': [6.43, 3.42],
    Ikoyi: [6.455, 3.435], Lekki: [6.44, 3.5], Ajah: [6.47, 3.57], Sangotedo: [6.47, 3.63], 'Ibeju-Lekki': [6.46, 3.9], Epe: [6.58, 3.98],
    Maryland: [6.57, 3.37], Gbagada: [6.555, 3.39], Ojota: [6.585, 3.385], Ketu: [6.6, 3.39], Magodo: [6.62, 3.385], Ikorodu: [6.62, 3.51],
    Ogba: [6.63, 3.34], Agege: [6.62, 3.32], Egbeda: [6.6, 3.29], Ikotun: [6.55, 3.27], Isolo: [6.53, 3.33], Oshodi: [6.555, 3.345],
    Mushin: [6.53, 3.355], Festac: [6.465, 3.285], Apapa: [6.45, 3.365], Ojo: [6.46, 3.18], Badagry: [6.42, 2.88], Alimosho: [6.61, 3.26],
  },
  Nasarawa: { Lafia: [8.49, 8.52], Mararaba: [9.03, 7.6], Keffi: [8.85, 7.87], Akwanga: [8.91, 8.41] },
  Niger: { Minna: [9.61, 6.56], Suleja: [9.18, 7.18], Bida: [9.08, 6.01], Kontagora: [10.4, 5.47] },
  Ogun: {
    Abeokuta: [7.15, 3.35], Ota: [6.69, 3.23], 'Ijebu Ode': [6.82, 3.92], Sagamu: [6.84, 3.65], Mowe: [6.81, 3.44], Ilaro: [6.89, 3.01],
  },
  Ondo: { Akure: [7.25, 5.2], Ondo: [7.09, 4.84], Owo: [7.2, 5.59], Ikare: [7.52, 5.76] },
  Osun: { Osogbo: [7.77, 4.56], 'Ile-Ife': [7.48, 4.56], Ilesa: [7.63, 4.74], Ede: [7.74, 4.44], Iwo: [7.64, 4.18] },
  Oyo: { Ibadan: [7.38, 3.91], Ogbomoso: [8.13, 4.25], Oyo: [7.85, 3.93], Iseyin: [7.97, 3.6], Saki: [8.67, 3.39] },
  Plateau: { Jos: [9.92, 8.89], Bukuru: [9.79, 8.87], Pankshin: [9.33, 9.44], Shendam: [8.88, 9.54] },
  Rivers: { 'Port Harcourt': [4.78, 7.01], 'Obio-Akpor': [4.85, 7.0], Eleme: [4.79, 7.12], Bonny: [4.45, 7.17], Omoku: [5.34, 6.66] },
  Sokoto: { Sokoto: [13.06, 5.24], Tambuwal: [12.4, 4.65] },
  Taraba: { Jalingo: [8.89, 11.36], Wukari: [7.87, 9.78] },
  Yobe: { Damaturu: [11.75, 11.96], Potiskum: [11.71, 11.08], Gashua: [12.87, 11.05], Nguru: [12.88, 10.45] },
  Zamfara: { Gusau: [12.17, 6.66], 'Kaura Namoda': [12.59, 6.59], 'Talata Mafara': [12.57, 6.07] },
}

export const NATIONWIDE = 'Nigeria'
export const STATES = Object.keys(PLACES)
export type Where = { state: string; area?: string }

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()

export const placeLabel = ({ state, area }: Where) => (area ? `${area}, ${state}` : state)

// A place someone serves is stored as text: "Nigeria", "Lagos" or "Lekki, Lagos".
export function parsePlace(label: string): Where {
  const cut = label.lastIndexOf(', ')
  return cut === -1 ? { state: label } : { area: label.slice(0, cut), state: label.slice(cut + 2) }
}

export function pointFor({ state, area }: Where): Point | null {
  const areas = PLACES[state]
  if (!areas) return null
  const known = area ? Object.keys(areas).find((a) => same(a, area)) : Object.keys(areas)[0]
  return known ? { lat: areas[known][0], lng: areas[known][1] } : null
}

// The listed area closest to a GPS reading, so "near me" can also match
// people who only said which areas they serve.
export function nearestPlace(point: Point): (Where & { distanceKm: number }) | null {
  let best: (Where & { distanceKm: number }) | null = null
  for (const state of STATES) {
    for (const [area, [lat, lng]] of Object.entries(PLACES[state])) {
      const distanceKm = haversineKm(point.lat, point.lng, lat, lng)
      if (!best || distanceKm < best.distanceKm) best = { state, area, distanceKm }
    }
  }
  return best && best.distanceKm <= 40 ? best : null
}

export type Located = {
  state?: string | null
  area?: string | null
  city?: string | null
  latitude?: number | string | null
  longitude?: number | string | null
  service_areas?: string[] | null
  service_radius_km?: number | null
}

export function locationLabel(item: Located): string {
  return item.state ? placeLabel({ state: item.state, area: item.area ?? undefined }) : item.city ?? ''
}

export function serves(item: Located, where: Where): boolean {
  return (item.service_areas ?? []).some((label) => {
    if (label === NATIONWIDE) return true
    const place = parsePlace(label)
    return same(place.state, where.state) && (!place.area || !where.area || same(place.area, where.area))
  })
}

export type SearchPlace = { where: Where | null; point: Point | null; radiusKm: number }
export type PlaceMatch = { matches: boolean; distanceKm: number | null; approximate: boolean; travels: boolean }

// One rule for businesses and solo workers: they are based there, close
// enough, or say they'll travel there.
export function matchPlace(item: Located, search: SearchPlace): PlaceMatch {
  const exact = item.latitude != null && item.longitude != null
  // Without coordinates, only a named area is precise enough to measure from.
  const from = exact
    ? { lat: Number(item.latitude), lng: Number(item.longitude) }
    : item.state && item.area ? pointFor({ state: item.state, area: item.area }) : null
  const distanceKm = from && search.point ? haversineKm(search.point.lat, search.point.lng, from.lat, from.lng) : null
  const { where } = search
  if (!where && !search.point) return { matches: true, distanceKm: null, approximate: !exact, travels: false }

  const basedThere = !!where && same(item.state, where.state) && (!where.area || same(item.area, where.area))
  const closeEnough = distanceKm !== null && distanceKm <= Math.max(search.radiusKm, item.service_radius_km ?? 0)
  const travels = !basedThere && !closeEnough && !!where && serves(item, where)
  return { matches: basedThere || closeEnough || travels, distanceKm, approximate: !exact, travels }
}

// People who only named an area are measured from its centre, so say "about".
export function distanceText({ distanceKm, approximate, travels }: PlaceMatch): string {
  if (travels) return 'Serves this area'
  if (distanceKm === null) return 'In this area'
  if (approximate) return distanceKm < 3 ? 'In this area' : `About ${Math.round(distanceKm)} km away`
  return distanceKm < 1 ? 'Nearby' : `${distanceKm.toFixed(1)} km away`
}
