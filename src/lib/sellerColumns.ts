// What public pages may send to a visitor's browser. Listed one by one so a
// new private column on sellers never ships to everyone by default, the way
// select('*') did with identity documents.
export const PUBLIC_SELLER_COLUMNS =
  'id, user_id, business_name, slug, bio, category, trade, city, country, currency, state, area, service_areas, whatsapp, whatsapp_verified_at, rating, order_count, completion_rate, verified, created_at, address, latitude, longitude, google_place_id, hours, licensed, logo_url, cover_photo_url, previous_business_name, previous_business_name_until, deactivated_at, available_now, is_personal_shim'
