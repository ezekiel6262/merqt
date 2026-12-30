-- Makes reputation, ratings, reviews and order payments something the
-- database works out, instead of something a user can write.
--
-- Before this, through the REST API: owners could set their own reputation,
-- star rating and project verification; anyone could review any business;
-- and either side of an order could mark it paid or released. The honest
-- path was broken too: confirming a project crashed on a missing column, and
-- rating updates were silently blocked by row security.
--
-- Guards use current_user, not auth.role(): inside a security definer
-- function current_user is the owner, so Merqt's own functions pass while a
-- direct client write does not.
--
-- Run this right before deploying the matching app code.

begin;

-- Calculated stats ---------------------------------------------------------

create or replace function public.update_seller_stats()
returns trigger as $$
declare target uuid := coalesce(new.seller_id, old.seller_id);
begin
  update sellers set
    rating = coalesce((
      select round(avg(rating)::numeric, 1) from reviews
      where seller_id = target and not hidden
    ), 0),
    order_count = (
      select count(*) from orders
      where seller_id = target and status in ('delivered', 'completed')
    ),
    completion_rate = coalesce((
      select round(
        count(*) filter (where status in ('delivered', 'completed')) * 100.0
        / nullif(count(*) filter (where status <> 'cancelled'), 0), 2)
      from orders where seller_id = target
    ), 0)
  where id = target;
  return null;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger after_review_insert on public.reviews;
create trigger update_seller_stats_on_review
  after insert or delete or update of rating, hidden on public.reviews
  for each row execute function public.update_seller_stats();
create trigger update_seller_stats_on_order
  after insert or update of status on public.orders
  for each row execute function public.update_seller_stats();

alter function public.update_buyer_order_count() security definer set search_path = public;

create or replace function public.update_user_reputation()
returns trigger as $$
declare
  target uuid := coalesce(new.user_id, old.user_id);
  verified_count integer;
begin
  select count(*) into verified_count from projects
  where user_id = target
    and moderation_status = 'approved'
    and verification_status in ('order_verified', 'client_confirmed');

  update users set
    reputation_score = verified_count,
    reputation_tier = case
      when verified_count >= 50 then 'Master'
      when verified_count >= 20 then 'Expert'
      when verified_count >= 5 then 'Skilled'
      when verified_count >= 1 then 'Emerging'
      else 'New'
    end
  where id = target;
  return null;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger update_user_reputation_on_review on public.reviews;
drop trigger update_user_reputation_on_project on public.projects;
create trigger update_user_reputation_on_project
  after insert or delete or update of verification_status, moderation_status on public.projects
  for each row execute function public.update_user_reputation();

create or replace function public.protect_user_stats()
returns trigger as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if tg_op = 'INSERT' then
    if new.reputation_score <> 0 or new.reputation_tier <> 'New' or new.order_count <> 0 then
      raise exception 'This field can only be changed by Merqt';
    end if;
  elsif (new.reputation_score, new.reputation_tier, new.order_count)
     is distinct from (old.reputation_score, old.reputation_tier, old.order_count) then
    raise exception 'This field can only be changed by Merqt';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger protect_user_stats
  before insert or update on public.users
  for each row execute function public.protect_user_stats();

create or replace function public.protect_seller_verification()
returns trigger as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if tg_op = 'INSERT' then
    if new.verified or new.identity_status <> 'none' or new.tier <> 'free'
       or new.rating <> 0 or new.order_count <> 0 or new.completion_rate <> 0 then
      raise exception 'This field can only be changed by Merqt';
    end if;
  elsif (new.verified, new.identity_status, new.tier, new.rating, new.order_count,
         new.completion_rate, new.is_personal_shim, new.user_id)
     is distinct from
        (old.verified, old.identity_status, old.tier, old.rating, old.order_count,
         old.completion_rate, old.is_personal_shim, old.user_id) then
    raise exception 'This field can only be changed by Merqt';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

-- Orders -------------------------------------------------------------------

create or replace function public.guard_order_changes()
returns trigger as $$
declare caller_is_buyer boolean;
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.payment_status <> 'pending' or new.payout_status <> 'pending'
       or new.paid_at is not null or new.released_at is not null or new.delivered_at is not null
       or new.paystack_reference is not null or new.dispute_status is not null then
      raise exception 'New orders must start as pending';
    end if;
    return new;
  end if;

  if (new.buyer_id, new.seller_id, new.product_id, new.quantity, new.total_amount,
      new.payment_method, new.offer_id, new.is_service, new.paystack_reference,
      new.paid_at, new.payout_status, new.created_at, new.dispute_status,
      new.dispute_reason, new.disputed_at, new.dispute_category, new.dispute_suggested_action)
     is distinct from
     (old.buyer_id, old.seller_id, old.product_id, old.quantity, old.total_amount,
      old.payment_method, old.offer_id, old.is_service, old.paystack_reference,
      old.paid_at, old.payout_status, old.created_at, old.dispute_status,
      old.dispute_reason, old.disputed_at, old.dispute_category, old.dispute_suggested_action) then
    raise exception 'These order details cannot be changed';
  end if;

  select exists (
    select 1 from users where id = old.buyer_id and clerk_id = auth.jwt() ->> 'sub'
  ) into caller_is_buyer;

  if new.payment_status is distinct from old.payment_status then
    if not (caller_is_buyer and old.payment_status = 'paid' and new.payment_status = 'released') then
      raise exception 'Only the client can release a payment, once it has been paid';
    end if;
  elsif new.released_at is distinct from old.released_at then
    raise exception 'These order details cannot be changed';
  end if;

  if new.status is distinct from old.status then
    if old.status in ('delivered', 'completed', 'cancelled') then
      raise exception 'This order is already closed';
    end if;
    if caller_is_buyer and new.status <> 'cancelled' then
      raise exception 'Only the business can update the progress of an order';
    end if;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger guard_order_changes
  before insert or update on public.orders
  for each row execute function public.guard_order_changes();

-- Reviews ------------------------------------------------------------------

create or replace function public.guard_review_insert()
returns trigger as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  -- Project reviews only come from respond_to_project() below.
  if new.project_id is not null or not exists (
    select 1 from orders o
    where o.id = new.order_id and o.buyer_id = new.buyer_id
      and o.seller_id = new.seller_id and o.product_id = new.product_id
      and o.status in ('delivered', 'completed')
  ) then
    raise exception 'You can only review your own completed orders';
  end if;
  new.hidden := false;
  new.flagged_suspicious := false;
  new.flag_reason := null;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger guard_review_insert
  before insert on public.reviews
  for each row execute function public.guard_review_insert();

create unique index reviews_one_per_project on public.reviews (project_id) where project_id is not null;

-- Projects -----------------------------------------------------------------

create unique index projects_one_per_order on public.projects (order_id) where order_id is not null;

-- Clients answer through respond_to_project(), so they no longer need (or
-- get) direct write access to someone else's project.
drop policy "projects client confirm" on public.projects;
drop trigger projects_guard_client_update on public.projects;
drop function public.projects_guard_client_update();

create or replace function public.guard_project_changes()
returns trigger as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if tg_op = 'UPDATE' then
    if old.verification_status in ('order_verified', 'client_confirmed') then
      raise exception 'Verified projects cannot be edited';
    end if;
    if new.user_id is distinct from old.user_id then
      raise exception 'A project cannot be moved to someone else';
    end if;
  end if;

  if not exists (select 1 from sellers where id = new.seller_id and user_id = new.user_id) then
    raise exception 'That business does not belong to you';
  end if;

  -- Whatever the client sent for these is ignored and worked out here. Any
  -- edit goes back through moderation.
  new.confirmed_at := null;
  new.moderation_status := 'flagged';
  new.moderation_reason := null;

  if new.order_id is not null then
    if not exists (
      select 1 from orders o join sellers s on s.id = o.seller_id
      where o.id = new.order_id and s.user_id = new.user_id
        and o.status in ('delivered', 'completed')
        and o.dispute_status is distinct from 'reported'
    ) then
      raise exception 'That order cannot be used to verify a project';
    end if;
    new.client_user_id := null;
    new.verification_status := 'order_verified';
  elsif new.client_user_id is not null then
    new.verification_status := 'pending_confirmation';
  else
    new.verification_status := 'unverified';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger guard_project_changes
  before insert or update on public.projects
  for each row execute function public.guard_project_changes();

-- Only ask the client once the project has passed moderation: before that
-- they can't see it, and unchecked content shouldn't reach them.
create or replace function public.notify_on_project_confirmation_requested()
returns trigger as $$
begin
  if new.client_user_id is not null
     and new.verification_status = 'pending_confirmation'
     and new.moderation_status = 'approved'
     and (tg_op = 'INSERT'
          or old.client_user_id is distinct from new.client_user_id
          or old.verification_status is distinct from 'pending_confirmation'
          or old.moderation_status is distinct from 'approved') then
    insert into notifications (recipient_user_id, type, actor_user_id, project_id)
    values (new.client_user_id, 'project_confirmation_requested', new.user_id, new.id);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

-- One call, so a review can never be saved without the confirmation or the
-- other way round.
create or replace function public.respond_to_project(p_project_id uuid, p_confirm boolean, p_rating integer default null)
returns void as $$
declare project projects%rowtype;
begin
  select p.* into project from projects p
  join users u on u.id = p.client_user_id
  where p.id = p_project_id and u.clerk_id = auth.jwt() ->> 'sub'
    and p.verification_status = 'pending_confirmation' and p.moderation_status = 'approved'
  for update of p;
  if not found then
    raise exception 'This project is not waiting for your confirmation';
  end if;

  if not coalesce(p_confirm, false) then
    update projects set verification_status = 'unverified', client_user_id = null where id = project.id;
    return;
  end if;

  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5';
  end if;
  insert into reviews (project_id, buyer_id, seller_id, rating)
  values (project.id, project.client_user_id, project.seller_id, p_rating);
  update projects set verification_status = 'client_confirmed', confirmed_at = now() where id = project.id;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function public.respond_to_project(uuid, boolean, integer) from public, anon;
grant execute on function public.respond_to_project(uuid, boolean, integer) to authenticated;

-- Callable by anyone until now, which let people send fake notifications.
-- Merqt's notify_* triggers run as the owner and still work.
revoke execute on function public.create_notification(uuid, text, uuid, uuid, uuid, uuid, uuid)
  from public, anon, authenticated;

-- Business limits ----------------------------------------------------------

-- A leftover one-per-user constraint blocked Premium's extra businesses.
alter table public.sellers drop constraint sellers_user_id_key;
create index sellers_user_id_idx on public.sellers (user_id);
create unique index sellers_one_shim_per_user on public.sellers (user_id) where is_personal_shim;

create or replace function public.enforce_business_limit()
returns trigger as $$
declare
  current_count int;
  allowed int;
begin
  if new.is_personal_shim then return new; end if;

  select max_businesses into allowed from users where id = new.user_id for update;
  select count(*) into current_count from sellers
  where user_id = new.user_id and not is_personal_shim;

  if current_count >= coalesce(allowed, 1) then
    raise exception 'You have reached your business profile limit';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

commit;
