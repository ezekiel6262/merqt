-- Finishes the trust work: honest prices, buyer-confirmed orders, listings
-- that can't skip moderation, and badges backed by something real.
--
-- Also adds products.moderation_reason. The app has always written it but it
-- never existed in production, so adding a listing failed every time.
--
-- Builds on merqt-trust-migration.sql. Run right before deploying the
-- matching app code.

begin;

-- Listings -----------------------------------------------------------------

alter table public.products add column if not exists moderation_reason text;

create or replace function public.guard_product_changes()
returns trigger as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if new.price is null or new.price < 0 then
    raise exception 'Enter a valid price';
  end if;

  -- New listings are created by the server once checked. Anything written
  -- directly waits for review, as does any edit to what was checked.
  if tg_op = 'INSERT'
     or (new.name, new.description, new.images, new.type)
        is distinct from (old.name, old.description, old.images, old.type) then
    new.moderation_status := 'flagged';
    new.moderation_reason := null;
  else
    new.moderation_status := old.moderation_status;
    new.moderation_reason := old.moderation_reason;
  end if;
  if tg_op = 'UPDATE' and new.seller_id is distinct from old.seller_id then
    raise exception 'A listing cannot be moved to another business';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger guard_product_changes
  before insert or update on public.products
  for each row execute function public.guard_product_changes();

-- Offers -------------------------------------------------------------------

create or replace function public.guard_offer_changes()
returns trigger as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.resulting_order_id is not null or new.amount is null or new.amount <= 0
       or not exists (select 1 from products where id = new.product_id and seller_id = new.seller_id) then
      raise exception 'That offer is not valid';
    end if;
    return new;
  end if;

  if (new.buyer_id, new.seller_id, new.product_id, new.amount, new.message, new.resulting_order_id)
     is distinct from
     (old.buyer_id, old.seller_id, old.product_id, old.amount, old.message, old.resulting_order_id) then
    raise exception 'An offer can only be accepted or declined';
  end if;
  if new.status is distinct from old.status
     and not (old.status = 'pending' and new.status in ('accepted', 'declined')) then
    raise exception 'This offer has already been answered';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger guard_offer_changes
  before insert or update on public.offers
  for each row execute function public.guard_offer_changes();

-- Orders -------------------------------------------------------------------

create or replace function public.guard_order_changes()
returns trigger as $$
declare
  caller_is_buyer boolean;
  product products%rowtype;
  expected numeric;
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.payment_status <> 'pending' or new.payout_status <> 'pending'
       or new.paid_at is not null or new.released_at is not null or new.delivered_at is not null
       or new.confirmed_at is not null or new.premises_confirmed
       or new.paystack_reference is not null or new.dispute_status is not null then
      raise exception 'New orders must start as pending';
    end if;

    select p.* into product from products p join sellers s on s.id = p.seller_id
    where p.id = new.product_id and p.seller_id = new.seller_id
      and p.moderation_status = 'approved' and p.in_stock and s.deactivated_at is null;
    if not found then
      raise exception 'This listing is not available';
    end if;

    if new.offer_id is not null then
      select amount into expected from offers
      where id = new.offer_id and buyer_id = new.buyer_id and product_id = new.product_id
        and status = 'accepted' and resulting_order_id is null;
      if not found or new.quantity <> 1 then
        raise exception 'That offer can no longer be used';
      end if;
    elsif new.is_service and product.type = 'service' and new.payment_method = 'direct'
          and new.budget is not null then
      -- A service request may name its own budget. The business sees it and
      -- decides whether to accept, and no money moves through Merqt.
      if new.budget <= 0 then raise exception 'Enter a valid budget'; end if;
      expected := new.budget;
    else
      if new.quantity < 1 then raise exception 'Choose a quantity of at least 1'; end if;
      expected := product.price * new.quantity;
    end if;

    if round(new.total_amount, 2) is distinct from round(expected, 2) then
      raise exception 'The price has changed - refresh the page and try again';
    end if;
    new.total_amount := expected;
    return new;
  end if;

  if (new.buyer_id, new.seller_id, new.product_id, new.quantity, new.total_amount,
      new.payment_method, new.offer_id, new.is_service, new.paystack_reference,
      new.paid_at, new.payout_status, new.created_at, new.dispute_status,
      new.dispute_reason, new.disputed_at, new.dispute_category, new.dispute_suggested_action,
      new.premises_confirmed)
     is distinct from
     (old.buyer_id, old.seller_id, old.product_id, old.quantity, old.total_amount,
      old.payment_method, old.offer_id, old.is_service, old.paystack_reference,
      old.paid_at, old.payout_status, old.created_at, old.dispute_status,
      old.dispute_reason, old.disputed_at, old.dispute_category, old.dispute_suggested_action,
      old.premises_confirmed) then
    raise exception 'These order details cannot be changed';
  end if;

  select exists (
    select 1 from users where id = old.buyer_id and clerk_id = auth.jwt() ->> 'sub'
  ) into caller_is_buyer;

  if new.payment_status is distinct from old.payment_status then
    if not (caller_is_buyer and old.payment_status = 'paid' and new.payment_status = 'released'
            and old.status in ('delivered', 'completed')) then
      raise exception 'Only the client can release a payment, once the order is paid and delivered';
    end if;
    -- Releasing the money is also saying the order arrived.
    new.confirmed_at := coalesce(old.confirmed_at, now());
  elsif new.released_at is distinct from old.released_at then
    raise exception 'These order details cannot be changed';
  elsif new.confirmed_at is distinct from old.confirmed_at then
    if not caller_is_buyer or old.confirmed_at is not null
       or old.status not in ('delivered', 'completed') or old.dispute_status = 'reported' then
      raise exception 'Only the client can confirm an order, once it is delivered';
    end if;
    new.confirmed_at := now();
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

-- Runs as the owner because buyers can't update offers. The row lock means
-- one accepted offer can never become two orders.
create or replace function public.mark_offer_used()
returns trigger as $$
begin
  update offers set resulting_order_id = new.id
  where id = new.offer_id and status = 'accepted' and resulting_order_id is null;
  if not found then
    raise exception 'That offer can no longer be used';
  end if;
  return null;
end;
$$ language plpgsql security definer set search_path = public;

create trigger mark_offer_used
  after insert on public.orders
  for each row when (new.offer_id is not null)
  execute function public.mark_offer_used();

-- Projects: an order proves work only once the buyer says it arrived --------

create or replace function public.guard_project_changes()
returns trigger as $$
declare order_confirmed_at timestamptz;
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
    select o.confirmed_at into order_confirmed_at
    from orders o join sellers s on s.id = o.seller_id
    where o.id = new.order_id and s.user_id = new.user_id
      and o.status in ('delivered', 'completed')
      and o.dispute_status is distinct from 'reported';
    if not found then
      raise exception 'That order cannot be used to verify a project';
    end if;
    new.client_user_id := null;
    new.confirmed_at := order_confirmed_at;
    new.verification_status :=
      case when order_confirmed_at is null then 'pending_confirmation' else 'order_verified' end;
  elsif new.client_user_id is not null then
    new.verification_status := 'pending_confirmation';
  else
    new.verification_status := 'unverified';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

create or replace function public.verify_projects_on_order_confirmed()
returns trigger as $$
begin
  update projects set verification_status = 'order_verified', confirmed_at = new.confirmed_at
  where order_id = new.id and verification_status = 'pending_confirmation';
  return null;
end;
$$ language plpgsql security definer set search_path = public;

create trigger verify_projects_on_order_confirmed
  after update of confirmed_at, payment_status on public.orders
  for each row when (old.confirmed_at is null and new.confirmed_at is not null)
  execute function public.verify_projects_on_order_confirmed();

-- Badges -------------------------------------------------------------------

-- "licensed" used to be a box owners ticked themselves, and google_place_id
-- could be any value. Both are now set by the server only.
create or replace function public.protect_seller_verification()
returns trigger as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if tg_op = 'INSERT' then
    if new.verified or new.identity_status <> 'none' or new.tier <> 'free'
       or new.rating <> 0 or new.order_count <> 0 or new.completion_rate <> 0
       or new.licensed or new.google_place_id is not null then
      raise exception 'This field can only be changed by Merqt';
    end if;
  elsif (new.verified, new.identity_status, new.tier, new.rating, new.order_count,
         new.completion_rate, new.is_personal_shim, new.user_id, new.licensed, new.google_place_id)
     is distinct from
        (old.verified, old.identity_status, old.tier, old.rating, old.order_count,
         old.completion_rate, old.is_personal_shim, old.user_id, old.licensed, old.google_place_id) then
    raise exception 'This field can only be changed by Merqt';
  end if;

  -- The Maps listing was matched on the old name, so a rename drops it.
  if tg_op = 'UPDATE' and new.business_name is distinct from old.business_name then
    new.google_place_id := null;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

commit;
