-- Specific trades and real locations for businesses and solo workers.
-- "category" stays as the broad group; "trade" is what someone actually does.
-- "city" stays as the display text (e.g. "Lekki, Lagos").
--
-- Only adds columns, so the code already running keeps working. Run before
-- deploying the matching app code.

begin;

alter table public.sellers
  add column trade text check (char_length(trade) <= 60),
  add column state text check (char_length(state) <= 40),
  add column area text check (char_length(area) between 1 and 60),
  add column service_areas text[] not null default '{}' check (cardinality(service_areas) <= 30);

alter table public.users
  add column category text check (char_length(category) <= 60),
  add column trade text check (char_length(trade) <= 60),
  add column state text check (char_length(state) <= 40),
  add column area text check (char_length(area) between 1 and 60),
  add column service_areas text[] not null default '{}' check (cardinality(service_areas) <= 30);

-- users columns are private until granted; these are public profile details.
grant select (category, trade, state, area, service_areas) on public.users to anon, authenticated;

update public.sellers set
  state = case city
    when 'Lagos' then 'Lagos' when 'Abuja' then 'Abuja (FCT)' when 'Port Harcourt' then 'Rivers'
    when 'Ibadan' then 'Oyo' when 'Kano' then 'Kano' when 'Enugu' then 'Enugu' when 'Benin City' then 'Edo' end,
  area = case when city in ('Port Harcourt', 'Ibadan', 'Benin City') then city end
where not is_personal_shim;

commit;
