-- Seller growth agent: cached Gemini tip, regenerated at most once a day
-- (checked in the route, not enforced here) so dashboard loads never wait
-- on a Gemini call.
alter table sellers
  add column growth_tip text,
  add column growth_tip_generated_at timestamptz;

-- Urgent services: a plain manual toggle, no auto-expiry - sellers turn it
-- on/off themselves. Buyers filter Discover to available-now sellers.
alter table sellers
  add column available_now boolean not null default false;
