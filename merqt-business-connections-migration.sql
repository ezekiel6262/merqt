-- Businesses say what they offer or are looking for, and Merqt matches the
-- two sides. Only adds things, so the code already running keeps working.
-- Run before deploying the matching app code.

begin;

create table public.business_posts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id) on delete cascade,
  kind text not null check (kind in ('offer', 'need')),
  item text not null check (char_length(item) between 2 and 80),
  quantity text check (char_length(quantity) <= 60),
  details text check (char_length(details) <= 500),
  -- Null means the other business can be anywhere in Nigeria.
  state text check (char_length(state) <= 40),
  -- The plain names two posts must share to match, e.g. {ginger}.
  tags text[] not null default '{}' check (cardinality(tags) <= 12),
  active boolean not null default true,
  moderation_status text not null default 'flagged' check (moderation_status in ('approved', 'flagged', 'rejected')),
  moderation_reason text,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
create index business_posts_tags_idx on public.business_posts using gin (tags);
create index business_posts_seller_idx on public.business_posts (seller_id);

alter table public.business_posts enable row level security;

create policy "business_posts read" on public.business_posts for select using (
  (active and moderation_status = 'approved')
  or seller_id in (select s.id from public.sellers s join public.users u on u.id = s.user_id where u.clerk_id = auth.jwt() ->> 'sub')
);
create policy "business_posts update own" on public.business_posts for update using (
  seller_id in (select s.id from public.sellers s join public.users u on u.id = s.user_id where u.clerk_id = auth.jwt() ->> 'sub')
);
create policy "business_posts delete own" on public.business_posts for delete using (
  seller_id in (select s.id from public.sellers s join public.users u on u.id = s.user_id where u.clerk_id = auth.jwt() ->> 'sub')
);

-- Posts are written by the server once checked. Owners can only pause,
-- resume or delete them.
revoke all on public.business_posts from anon, authenticated;
grant select on public.business_posts to anon, authenticated;
grant update (active), delete on public.business_posts to authenticated;
grant all on public.business_posts to service_role;

create or replace function public.seller_covers_state(s public.sellers, wanted text)
returns boolean as $$
  select wanted is null or s.state = wanted or exists (
    select 1 from unnest(s.service_areas) place
    where place = 'Nigeria' or place = wanted or right(place, char_length(wanted) + 2) = ', ' || wanted
  );
$$ language sql immutable set search_path = public;

-- The single definition of a match, used for the page and notifications.
create or replace function public.matching_business_posts(p_post uuid)
returns setof public.business_posts as $$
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
    and seller_covers_state(them, mine.state) and seller_covers_state(me, other.state);
$$ language sql stable security definer set search_path = public;
revoke execute on function public.matching_business_posts(uuid) from public, anon, authenticated;

create or replace function public.my_business_matches()
returns table (post_id uuid, match_id uuid) as $$
  select mine.id, m.id
  from users u
  join sellers s on s.user_id = u.id
  join business_posts mine on mine.seller_id = s.id
  cross join lateral matching_business_posts(mine.id) m
  where u.clerk_id = auth.jwt() ->> 'sub'
  order by m.created_at desc
  limit 300;
$$ language sql stable security definer set search_path = public;
revoke execute on function public.my_business_matches() from public, anon;
grant execute on function public.my_business_matches() to authenticated;

create or replace function public.prepare_business_post()
returns trigger as $$
begin
  if tg_op = 'INSERT' then
    perform 1 from sellers where id = new.seller_id for update;
    if (select count(*) from business_posts where seller_id = new.seller_id) >= 20 then
      raise exception 'You can have up to 20 posts. Delete one you no longer need first.';
    end if;
    new.notified_at := null;
  end if;
  -- Set once, so pausing and resuming never notifies people again.
  if new.notified_at is null and new.active and new.moderation_status = 'approved' then
    new.notified_at := now();
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger prepare_business_post before insert or update on public.business_posts
  for each row execute function public.prepare_business_post();

create or replace function public.notify_business_matches()
returns trigger as $$
begin
  if new.notified_at is null or (tg_op = 'UPDATE' and old.notified_at is not null) then return null; end if;
  insert into notifications (recipient_user_id, type, actor_user_id, actor_seller_id)
  select distinct them.user_id, 'business_match', me.user_id, me.id
  from matching_business_posts(new.id) m
  join sellers them on them.id = m.seller_id
  join sellers me on me.id = new.seller_id
  limit 100;
  return null;
end;
$$ language plpgsql security definer set search_path = public;

create trigger notify_business_matches after insert or update on public.business_posts
  for each row execute function public.notify_business_matches();

commit;
