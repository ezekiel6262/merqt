-- Phase 1 of the reputation/portfolio pivot: proof-of-work lives on the
-- personal profile, not the business one. Every hireable person gets an
-- invisible "shim" seller so the existing, hardened messaging/order/escrow
-- machinery keeps working unchanged - see the plan doc for why this is
-- safer than rearchitecting conversations/orders to drop seller_id.

alter table sellers add column if not exists is_personal_shim boolean not null default false;

alter table users
  add column if not exists headline text,
  add column if not exists skills text[],
  add column if not exists years_experience integer,
  add column if not exists certifications text[],
  add column if not exists service_radius_km integer,
  add column if not exists reputation_score integer not null default 0,
  add column if not exists reputation_tier text not null default 'New';

create table if not exists projects (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references users(id) on delete cascade,
  seller_id uuid not null references sellers(id),
  order_id uuid references orders(id) on delete set null,
  title text not null,
  description text,
  photos text[],
  video_url text,
  cost_range text,
  duration text,
  completed_at date,
  category text,
  verification_status text not null default 'unverified',
  client_user_id uuid references users(id) on delete set null,
  confirmed_at timestamptz,
  moderation_status text not null default 'flagged',
  moderation_reason text,
  created_at timestamptz not null default now()
);

alter table projects add constraint projects_verification_status_chk
  check (verification_status in ('unverified', 'pending_confirmation', 'order_verified', 'client_confirmed'));

-- Reviews can now attach to a project instead of an order - buyer_id/seller_id
-- stay required (a project always has a seller_id via the shim), only the
-- order/product link becomes optional.
alter table reviews
  alter column order_id drop not null,
  alter column product_id drop not null,
  add column if not exists project_id uuid references projects(id) on delete cascade;

alter table reviews add constraint reviews_target_chk
  check ((order_id is not null and project_id is null) or (order_id is null and project_id is not null));

alter table notifications add column if not exists project_id uuid references projects(id) on delete cascade;

-- RLS
alter table projects enable row level security;

create policy "projects public read" on projects for select
  using (moderation_status = 'approved' or user_id in (select id from users where clerk_id = auth.jwt()->>'sub'));

create policy "projects owner insert" on projects for insert
  with check (user_id in (select id from users where clerk_id = auth.jwt()->>'sub'));

create policy "projects owner update" on projects for update
  using (user_id in (select id from users where clerk_id = auth.jwt()->>'sub'))
  with check (user_id in (select id from users where clerk_id = auth.jwt()->>'sub'));

create policy "projects client confirm" on projects for update
  using (client_user_id in (select id from users where clerk_id = auth.jwt()->>'sub'));

-- Field-level guard: RLS WITH CHECK clauses across multiple applicable
-- policies are OR'd together in Postgres, so the client-confirm policy
-- having no column restriction of its own would otherwise let a malicious
-- tagged client satisfy the *owner* policy's with_check by trying to
-- reassign user_id to themselves. This trigger is the real enforcement -
-- same pattern as the buyer_requests immutability guard from earlier.
create or replace function public.projects_guard_client_update()
returns trigger as $$
declare caller_is_owner boolean;
begin
  select exists(select 1 from users where id = new.user_id and clerk_id = auth.jwt()->>'sub') into caller_is_owner;
  if not caller_is_owner then
    if new.user_id is distinct from old.user_id
       or new.seller_id is distinct from old.seller_id
       or new.order_id is distinct from old.order_id
       or new.client_user_id is distinct from old.client_user_id
       or new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.photos is distinct from old.photos
    then
      raise exception 'Only the project owner can edit project details';
    end if;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists projects_guard_client_update on projects;
create trigger projects_guard_client_update
  before update on projects
  for each row execute function public.projects_guard_client_update();

-- Reputation rollup, mirroring update_seller_stats()'s shape exactly.
-- v1 is deliberately simple: verified project count drives the score/tier.
create or replace function public.update_user_reputation()
returns trigger as $$
declare target_user_id uuid;
declare verified_count integer;
begin
  target_user_id := coalesce(
    (select user_id from projects where id = coalesce(new.project_id, old.project_id)),
    (select user_id from sellers where id = coalesce(new.seller_id, old.seller_id))
  );
  if target_user_id is null then
    return coalesce(new, old);
  end if;

  select count(*) into verified_count from projects
  where user_id = target_user_id and verification_status in ('order_verified', 'client_confirmed');

  update users set
    reputation_score = verified_count,
    reputation_tier = case
      when verified_count >= 50 then 'Master'
      when verified_count >= 20 then 'Expert'
      when verified_count >= 5 then 'Skilled'
      when verified_count >= 1 then 'Emerging'
      else 'New'
    end
  where id = target_user_id;

  return coalesce(new, old);
end;
$$ language plpgsql;

drop trigger if exists update_user_reputation_on_review on reviews;
create trigger update_user_reputation_on_review
  after insert or update on reviews
  for each row execute function public.update_user_reputation();

drop trigger if exists update_user_reputation_on_project on projects;
create trigger update_user_reputation_on_project
  after update of verification_status on projects
  for each row execute function public.update_user_reputation();

-- Notify the tagged client when a project needs their confirmation.
create or replace function public.notify_on_project_confirmation_requested()
returns trigger as $$
begin
  if new.client_user_id is not null and new.verification_status = 'pending_confirmation'
     and (tg_op = 'INSERT' or old.client_user_id is distinct from new.client_user_id or old.verification_status is distinct from 'pending_confirmation') then
    insert into notifications (recipient_user_id, type, actor_user_id, project_id)
    values (new.client_user_id, 'project_confirmation_requested', new.user_id, new.id);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists notify_on_project_confirmation_requested on projects;
create trigger notify_on_project_confirmation_requested
  after insert or update on projects
  for each row execute function public.notify_on_project_confirmation_requested();
