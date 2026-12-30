-- Tracks refunds owed when a paid order is cancelled, tells the admin, and puts
-- orders and offers in the notification bell.
begin;

alter table public.orders add column if not exists refund_status text
  constraint orders_refund_status_check check (refund_status in ('needed', 'refunded'));
alter table public.orders add column if not exists refunded_at timestamptz;

-- Covers both ways round: a paid order being cancelled, and a payment landing
-- on an order that was cancelled while the client was still paying.
create or replace function public.set_refund_needed()
returns trigger language plpgsql set search_path to 'public'
as $function$
begin
  if new.status = 'cancelled' and new.payment_status = 'paid' and new.refund_status is null then
    new.refund_status := 'needed';
  end if;
  return new;
end;
$function$;
revoke all on function public.set_refund_needed() from public, anon, authenticated;
-- Runs after guard_order_changes: triggers fire in name order.
drop trigger if exists set_refund_needed on public.orders;
create trigger set_refund_needed before update on public.orders
  for each row execute function public.set_refund_needed();
update public.orders set refund_status = 'needed'
  where status = 'cancelled' and payment_status = 'paid' and refund_status is null;

-- Who to tell. The admin page stores this once it has checked who they are.
create or replace function public.refund_admin()
returns uuid language sql stable security definer set search_path to 'public'
as $function$
  select u.id from platform_settings p join users u on u.id::text = p.value where p.key = 'admin_user_id'
$function$;
revoke all on function public.refund_admin() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_order_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
       or new.paystack_reference is not null or new.dispute_status is not null
       or new.refund_status is not null or new.refunded_at is not null then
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
      new.premises_confirmed, new.refund_status, new.refunded_at)
     is distinct from
     (old.buyer_id, old.seller_id, old.product_id, old.quantity, old.total_amount,
      old.payment_method, old.offer_id, old.is_service, old.paystack_reference,
      old.paid_at, old.payout_status, old.created_at, old.dispute_status,
      old.dispute_reason, old.disputed_at, old.dispute_category, old.dispute_suggested_action,
      old.premises_confirmed, old.refund_status, old.refunded_at) then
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
    if new.status <> 'cancelled' and old.payment_method = 'platform' and old.payment_status = 'pending' then
      raise exception 'The client has not paid for this order yet';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.email_on_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  owner_id uuid;
  business text;
  client text;
  actor uuid;
  sell constant text := '/dashboard/orders';
  buy constant text := '/activity';
begin
  select user_id, business_name into owner_id, business from sellers where id = new.seller_id;
  select name into client from users where id = new.buyer_id;
  select id into actor from users where clerk_id = auth.jwt() ->> 'sub';

  -- An online order counts once it is paid: until then it may be abandoned.
  if (tg_op = 'INSERT' and new.payment_method is distinct from 'platform')
     or (tg_op = 'UPDATE' and new.payment_status = 'paid' and old.payment_status is distinct from 'paid'
         and new.status <> 'cancelled') then
    perform queue_email_alert(owner_id, new.buyer_id, 'orders', 'order_new', client, sell, 'order_new:' || new.id);
  end if;
  if tg_op = 'INSERT' then return null; end if;

  if new.refund_status = 'needed' and old.refund_status is null then
    perform queue_email_alert(refund_admin(), null, 'orders', 'refund_needed', client, '/admin/refunds', 'refund_needed:' || new.id);
  elsif new.refund_status = 'refunded' and old.refund_status is distinct from 'refunded' then
    perform queue_email_alert(new.buyer_id, null, 'orders', 'refund_sent', business, buy, 'refund_sent:' || new.id);
  end if;

  if new.payment_status = 'released' and old.payment_status is distinct from 'released' then
    perform queue_email_alert(owner_id, actor, 'orders', 'payment_released', client, sell, 'released:' || new.id);
  end if;

  if new.status is distinct from old.status then
    if new.status in ('confirmed', 'accepted', 'dispatched', 'delivered', 'completed') then
      perform queue_email_alert(new.buyer_id, actor, 'orders', 'order_' || new.status, business, buy,
        'order_' || new.status || ':' || new.id);
    elsif new.status = 'cancelled' then
      perform queue_email_alert(new.buyer_id, actor, 'orders', 'order_cancelled', business, buy, 'cancelled:' || new.id || ':buyer');
      if new.payment_method is distinct from 'platform' or new.payment_status <> 'pending' then
        perform queue_email_alert(owner_id, actor, 'orders', 'order_cancelled', client, sell, 'cancelled:' || new.id || ':seller');
      end if;
    end if;
  end if;

  if new.dispute_status = 'reported' and old.dispute_status is distinct from 'reported' then
    perform queue_email_alert(owner_id, actor, 'orders', 'dispute_reported', client, sell, 'dispute:' || new.id);
  elsif new.dispute_status = 'resolved' and old.dispute_status is distinct from 'resolved' then
    perform queue_email_alert(owner_id, null, 'orders', 'dispute_resolved', client, sell, 'resolved:' || new.id || ':seller');
    perform queue_email_alert(new.buyer_id, null, 'orders', 'dispute_resolved', business, buy, 'resolved:' || new.id || ':buyer');
  end if;
  return null;
exception when others then
  raise warning 'email alert not queued: %', sqlerrm;
  return null;
end;
$function$;

-- actor_seller_id is the business an entry is about. The bell uses the type to
-- decide whether to name the business or the client.
create or replace function public.notify_on_order()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  owner_id uuid;
  actor uuid;
begin
  select user_id into owner_id from sellers where id = new.seller_id;
  select id into actor from users where clerk_id = auth.jwt() ->> 'sub';

  if (tg_op = 'INSERT' and new.payment_method is distinct from 'platform')
     or (tg_op = 'UPDATE' and new.payment_status = 'paid' and old.payment_status is distinct from 'paid'
         and new.status <> 'cancelled') then
    perform create_notification(owner_id, 'order_new', new.buyer_id, new.seller_id, null, new.id, null);
  end if;
  if tg_op = 'INSERT' then return null; end if;

  if new.refund_status = 'needed' and old.refund_status is null then
    -- Not create_notification: the admin may be the client on this order.
    insert into notifications (recipient_user_id, type, actor_user_id, actor_seller_id, order_id)
    select a, 'refund_needed', new.buyer_id, new.seller_id, new.id from refund_admin() a where a is not null;
  elsif new.refund_status = 'refunded' and old.refund_status is distinct from 'refunded' then
    perform create_notification(new.buyer_id, 'refund_sent', owner_id, new.seller_id, null, new.id, null);
  end if;

  if new.payment_status = 'released' and old.payment_status is distinct from 'released' then
    perform create_notification(owner_id, 'payment_released', new.buyer_id, new.seller_id, null, new.id, null);
  end if;

  if new.status is distinct from old.status then
    if new.status in ('confirmed', 'accepted', 'dispatched', 'delivered', 'completed') then
      perform create_notification(new.buyer_id, 'order_' || new.status, owner_id, new.seller_id, null, new.id, null);
    elsif new.status = 'cancelled' then
      if actor is distinct from new.buyer_id then
        perform create_notification(new.buyer_id, 'order_cancelled', owner_id, new.seller_id, null, new.id, null);
      end if;
      -- An unpaid online order was never shown to them as an order.
      if actor is distinct from owner_id
         and (new.payment_method is distinct from 'platform' or new.payment_status <> 'pending') then
        perform create_notification(owner_id, 'order_cancelled_by_client', new.buyer_id, new.seller_id, null, new.id, null);
      end if;
    end if;
  end if;

  if new.dispute_status = 'reported' and old.dispute_status is distinct from 'reported' then
    perform create_notification(owner_id, 'dispute_reported', new.buyer_id, new.seller_id, null, new.id, null);
  elsif new.dispute_status = 'resolved' and old.dispute_status is distinct from 'resolved' then
    perform create_notification(owner_id, 'dispute_resolved_for_business', new.buyer_id, new.seller_id, null, new.id, null);
    perform create_notification(new.buyer_id, 'dispute_resolved', owner_id, new.seller_id, null, new.id, null);
  end if;
  return null;
exception when others then
  -- A missed notification must never stop an order.
  raise warning 'order notification not saved: %', sqlerrm;
  return null;
end;
$function$;
revoke all on function public.notify_on_order() from public, anon, authenticated;
drop trigger if exists notify_on_order on public.orders;
create trigger notify_on_order after insert or update on public.orders
  for each row execute function public.notify_on_order();

create or replace function public.notify_on_offer()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  owner_id uuid;
begin
  select user_id into owner_id from sellers where id = new.seller_id;
  if tg_op = 'INSERT' then
    perform create_notification(owner_id, 'offer_new', new.buyer_id, new.seller_id, null, null, null);
  elsif new.status = 'declined' and old.status is distinct from 'declined' then
    perform create_notification(new.buyer_id, 'offer_declined', owner_id, new.seller_id, null, null, null);
  end if;
  return null;
exception when others then
  raise warning 'offer notification not saved: %', sqlerrm;
  return null;
end;
$function$;
revoke all on function public.notify_on_offer() from public, anon, authenticated;
drop trigger if exists notify_on_offer on public.offers;
create trigger notify_on_offer after insert or update on public.offers
  for each row execute function public.notify_on_offer();

-- The bell has always listened for live updates, but they were never sent.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

commit;
