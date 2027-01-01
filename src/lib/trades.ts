// Broad groups. Names already saved on businesses must not be renamed.
export const TRADE_GROUPS: Record<string, string[]> = {
  'Home Services': [
    'Plumber', 'Electrician', 'Cleaner', 'Housekeeper', 'Nanny', 'Laundry', 'AC and Fridge Repair', 'Generator Repair', 'Solar and Inverter Installer',
    'Carpenter', 'Painter', 'Tiler', 'Bricklayer', 'Welder', 'Builder', 'Gardener', 'Pest Control', 'Borehole Driller', 'Security Guard',
  ],
  'Food and Catering': ['Private Chef', 'Caterer', 'Food Seller', 'Baker', 'Small Chops', 'Drinks Supplier', 'Grocery Seller'],
  'Farming and Produce': ['Crop Farmer', 'Poultry Farmer', 'Fish Farmer', 'Livestock Farmer', 'Food Processor', 'Produce Buyer'],
  'Wholesale and Export': ['Exporter', 'Importer', 'Wholesaler', 'Distributor', 'Manufacturer', 'Packaging Supplier'],
  'Transport and Delivery': ['Dispatch Rider', 'Driver', 'Haulage', 'Movers', 'Car Hire', 'Mechanic', 'Car Wash', 'Clearing Agent'],
  'Fashion and Textiles': ['Tailor', 'Fashion Designer', 'Fabric Seller', 'Clothing Seller', 'Shoemaker', 'Jewellery Maker', 'Bag Maker'],
  'Beauty and Wellness': ['Hair Stylist', 'Barber', 'Makeup Artist', 'Nail Technician', 'Massage Therapist', 'Skincare', 'Fitness Trainer', 'Caregiver'],
  'Electronics and Gadgets': ['Phone Repair', 'Laptop Repair', 'Phone Seller', 'Electronics Seller', 'CCTV Installer'],
  'Creative Services': ['Photographer', 'Videographer', 'Graphic Designer', 'Event Planner', 'Decorator', 'DJ', 'MC', 'Musician', 'Printer', 'Writer'],
  'Professional Services': [
    'Web Developer', 'Accountant', 'Lawyer', 'Tutor', 'Digital Marketer', 'Virtual Assistant', 'Architect', 'Surveyor', 'Estate Agent', 'Consultant',
  ],
  Other: [],
}

export const GROUPS = Object.keys(TRADE_GROUPS)
export const TRADES = Object.values(TRADE_GROUPS).flat()

// Other words people type when they want one of these.
const ALSO: Record<string, string> = {
  Plumber: 'plumbing pipe leak toilet tap', Electrician: 'electrical wiring light', Cleaner: 'cleaning janitor', Housekeeper: 'maid househelp help housekeeping',
  Nanny: 'childcare babysitter', Laundry: 'dry cleaning washing ironing', 'AC and Fridge Repair': 'air conditioner cooling refrigerator freezer',
  Carpenter: 'carpentry furniture wood', Painter: 'painting', Tiler: 'tiling tiles', Bricklayer: 'mason masonry', Welder: 'welding gate iron',
  Builder: 'building construction contractor', Gardener: 'gardening landscaping', 'Private Chef': 'cook cooking', Caterer: 'catering party food',
  'Food Seller': 'restaurant canteen mama put meals', Baker: 'cake bread bakery pastry', 'Grocery Seller': 'provisions foodstuff',
  'Crop Farmer': 'farm farming ginger cassava yam rice maize', 'Poultry Farmer': 'chicken eggs farm', 'Fish Farmer': 'catfish farm', 'Livestock Farmer': 'goat cow cattle ram farm',
  Exporter: 'export exporting', Importer: 'import importing', Wholesaler: 'wholesale bulk', Manufacturer: 'factory manufacturing',
  'Dispatch Rider': 'delivery courier logistics bike', Haulage: 'truck logistics freight', Movers: 'moving relocation', Mechanic: 'car repair auto',
  Tailor: 'sewing tailoring seamstress', 'Fabric Seller': 'ankara lace textile material', 'Hair Stylist': 'hairdresser braids wig salon',
  Barber: 'haircut barbing', 'Makeup Artist': 'mua make-up', 'Nail Technician': 'nails manicure', 'Fitness Trainer': 'gym personal', Caregiver: 'nurse elderly',
  'Phone Repair': 'screen iphone', 'Laptop Repair': 'computer', Photographer: 'photography photo wedding', Videographer: 'video editing', 'Event Planner': 'wedding party events',
  'Web Developer': 'website software app programmer', Accountant: 'accounting bookkeeping tax', Lawyer: 'legal attorney', Tutor: 'teacher lesson lessons', 'Estate Agent': 'house rent property',
}

export type TradeChoice = { category: string; trade: string | null }

export const groupOf = (trade: string) => GROUPS.find((g) => TRADE_GROUPS[g].includes(trade)) ?? null

const FILLER = new Set(['a', 'an', 'the', 'in', 'at', 'near', 'me', 'my', 'for', 'and', 'to', 'who', 'can', 'i', 'need', 'want', 'around', 'someone', 'good', 'best', 'fix', 'fixing'])
const wordsOf = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean)
const stem = (word: string) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word)

// Every meaningful word typed has to start a word on the profile, so
// "plumbers in lekki" finds a Plumber based in Lekki.
export function matchesText(query: string, item: Record<string, unknown>): boolean {
  const wanted = wordsOf(query).filter((w) => !FILLER.has(w)).map(stem)
  if (wanted.length === 0) return true
  const trade = item.trade as string | null
  const text = [
    item.business_name, item.name, item.headline, item.bio, item.category, trade, trade && ALSO[trade],
    item.city, item.area, item.state, ...((item.skills as string[]) ?? []), ...((item.service_areas as string[]) ?? []),
  ].filter(Boolean).join(' ')
  const have = wordsOf(text)
  return wanted.every((w) => have.some((h) => h.startsWith(w)))
}
