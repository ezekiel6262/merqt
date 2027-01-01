-- Lets businesses work from any country and price in their own currency.
-- Everything that exists today is Nigerian and in naira.
begin;

alter table public.sellers
  add column if not exists country text not null default 'NG' check (country ~ '^[A-Z]{2}$'),
  add column if not exists currency text not null default 'NGN' check (currency ~ '^[A-Z]{3}$');
alter table public.users
  add column if not exists country text not null default 'NG' check (country ~ '^[A-Z]{2}$');
-- Members can only read the columns of users they were given.
grant select (country) on public.users to anon, authenticated;
alter table public.buyer_requests
  add column if not exists country text not null default 'NG' check (country ~ '^[A-Z]{2}$'),
  add column if not exists currency text not null default 'NGN' check (currency ~ '^[A-Z]{3}$');
-- Kept on the order, so it still reads right if the business changes currency.
alter table public.orders
  add column if not exists currency text not null default 'NGN' check (currency ~ '^[A-Z]{3}$');
-- The country of the businesses a post is for. Empty means any country.
alter table public.business_posts
  add column if not exists country text default 'NG' check (country ~ '^[A-Z]{2}$');

-- Changing currency would turn a listing at 15,000 naira into one at 15,000 dollars.
create or replace function public.guard_seller_currency()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.currency is distinct from old.currency and (
    exists (select 1 from products where seller_id = old.id)
    or exists (select 1 from offers where seller_id = old.id and (status = 'pending' or (status = 'accepted' and resulting_order_id is null)))
  ) then
    raise exception 'You can only change currency while you have no listings or open offers';
  end if;
  return new;
end;
$function$;
revoke all on function public.guard_seller_currency() from public, anon, authenticated;
drop trigger if exists guard_seller_currency on public.sellers;
create trigger guard_seller_currency before update on public.sellers
  for each row execute function public.guard_seller_currency();

-- Also settles the currency now. Payments through Merqt are only in naira.
create or replace function public.set_merqt_fee()
returns trigger language plpgsql set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    select currency into new.currency from sellers where id = new.seller_id;
    if new.payment_method = 'platform' and new.currency <> 'NGN' then
      raise exception 'Paying through Merqt is only available in naira';
    end if;
    new.merqt_fee := case when new.payment_method = 'platform' then escrow_fee(new.total_amount) else 0 end;
    new.paystack_fee := null;
  elsif new.merqt_fee is distinct from old.merqt_fee or new.currency is distinct from old.currency
     or (current_user in ('anon', 'authenticated') and new.paystack_fee is distinct from old.paystack_fee) then
    raise exception 'These order details cannot be changed';
  end if;
  return new;
end;
$function$;

-- Whether a business is in, or says it serves, the place a post asks for.
create or replace function public.seller_covers(s public.sellers, wanted_country text, wanted_state text)
returns boolean language sql immutable set search_path to 'public'
as $function$
  select wanted_country is null or 'Worldwide' = any (s.service_areas) or (
    s.country = wanted_country and (
      wanted_state is null or s.state = wanted_state or exists (
        select 1 from unnest(s.service_areas) place
        where place = 'Nigeria' or place = wanted_state or right(place, char_length(wanted_state) + 2) = ', ' || wanted_state
      )
    )
  )
$function$;

create or replace function public.matching_business_posts(p_post uuid)
returns setof public.business_posts language sql stable security definer set search_path to 'public'
as $function$
  select other.*
  from business_posts mine
  join sellers me on me.id = mine.seller_id
  join business_posts other on other.kind <> mine.kind and other.tags && mine.tags
  join sellers them on them.id = other.seller_id
  where mine.id = p_post
    and mine.active and mine.moderation_status = 'approved'
    and other.active and other.moderation_status = 'approved'
    and them.user_id <> me.user_id
    and me.deactivated_at is null and them.deactivated_at is null
    and seller_covers(them, mine.country, mine.state) and seller_covers(me, other.country, other.state)
$function$;
revoke execute on function public.matching_business_posts(uuid) from public, anon, authenticated;
drop function if exists public.seller_covers_state(public.sellers, text);

commit;
