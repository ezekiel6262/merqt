-- Lets a business move a client's request forward after taking it. Until now
-- the only rule covered taking an open request, so "Mark in progress" and
-- "Mark completed" silently did nothing. Also stops cancelled requests being
-- taken, and online orders being sent out before they are paid.
begin;

drop policy if exists buyer_requests_seller_claim on public.buyer_requests;
create policy buyer_requests_seller_claim on public.buyer_requests for update
  using (responding_seller_id is null and status = 'open')
  with check (status = 'responded' and responding_seller_id in (
    select s.id from public.sellers s join public.users u on u.id = s.user_id
    where u.clerk_id = (auth.jwt() ->> 'sub')
  ));

drop policy if exists buyer_requests_seller_progress on public.buyer_requests;
create policy buyer_requests_seller_progress on public.buyer_requests for update
  using (status in ('responded', 'in_progress') and responding_seller_id in (
    select s.id from public.sellers s join public.users u on u.id = s.user_id
    where u.clerk_id = (auth.jwt() ->> 'sub')
  ))
  with check (status in ('in_progress', 'completed') and responding_seller_id in (
    select s.id from public.sellers s join public.users u on u.id = s.user_id
    where u.clerk_id = (auth.jwt() ->> 'sub')
  ));

-- The rules above decide who can change a request. This decides what.
create or replace function public.guard_request_changes()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if exists (select 1 from users where id = old.buyer_id and clerk_id = auth.jwt() ->> 'sub') then
    if new.responding_seller_id is distinct from old.responding_seller_id
       or (new.status is distinct from old.status
           and not (new.status = 'cancelled' and old.status in ('open', 'responded', 'in_progress'))) then
      raise exception 'You can only cancel your own request';
    end if;
    return new;
  end if;

  if to_jsonb(new) - 'status' - 'responding_seller_id' is distinct from to_jsonb(old) - 'status' - 'responding_seller_id'
     or not (
       (old.status = 'open' and new.status = 'responded' and old.responding_seller_id is null)
       or (new.responding_seller_id is not distinct from old.responding_seller_id
           and (old.status, new.status) in (('responded', 'in_progress'), ('in_progress', 'completed')))
     ) then
    raise exception 'This request cannot be changed that way';
  end if;
  return new;
end;
$function$;

drop trigger if exists guard_request_changes on public.buyer_requests;
create trigger guard_request_changes before update on public.buyer_requests
  for each row execute function public.guard_request_changes();
revoke all on function public.guard_request_changes() from public, anon, authenticated;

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
    if new.status <> 'cancelled' and old.payment_method = 'platform' and old.payment_status = 'pending' then
      raise exception 'The client has not paid for this order yet';
    end if;
  end if;
  return new;
end;
$function$;

commit;
