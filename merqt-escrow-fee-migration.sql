-- Merqt's fee on orders paid through Merqt: 5% + N100, taken from the seller's
-- share. The database sets it when the order is placed, and it never changes
-- after that. Direct orders, and orders from before this, have no fee.
begin;

alter table public.orders add column if not exists merqt_fee numeric(12,2) not null default 0;
-- What Paystack charged Merqt for the payment.
alter table public.orders add column if not exists paystack_fee numeric(12,2);

-- Keep in step with src/lib/fees.ts, which shows sellers the fee beforehand.
create or replace function public.escrow_fee(total numeric)
returns numeric language sql immutable set search_path to 'public'
as $function$
  select least(round(total * 0.05 + 100, 2), total)
$function$;

create or replace function public.set_merqt_fee()
returns trigger language plpgsql set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    new.merqt_fee := case when new.payment_method = 'platform' then escrow_fee(new.total_amount) else 0 end;
    new.paystack_fee := null;
  elsif new.merqt_fee is distinct from old.merqt_fee
     or (current_user in ('anon', 'authenticated') and new.paystack_fee is distinct from old.paystack_fee) then
    raise exception 'These order details cannot be changed';
  end if;
  return new;
end;
$function$;
revoke all on function public.set_merqt_fee() from public, anon, authenticated;
-- Runs after guard_order_changes, which settles the total: triggers fire in name order.
drop trigger if exists set_merqt_fee on public.orders;
create trigger set_merqt_fee before insert or update on public.orders
  for each row execute function public.set_merqt_fee();

-- For the admin page. A payment with no recorded Paystack charge uses their
-- standard Nigerian price. Cancelled orders earn nothing but still cost it.
create or replace function public.escrow_earnings()
returns table (completed bigint, fees numeric, refunded bigint, paystack_charges numeric, held bigint, held_fees numeric)
language sql stable set search_path to 'public'
as $function$
  with paid as (
    select payment_status = 'released' as done, status = 'cancelled' as cancelled, merqt_fee,
      coalesce(paystack_fee, least(round(total_amount * 0.015 + case when total_amount >= 2500 then 100 else 0 end, 2), 2000)) as charge
    from orders where payment_method = 'platform' and payment_status in ('paid', 'released')
  )
  select count(*) filter (where done), coalesce(sum(merqt_fee) filter (where done), 0),
    count(*) filter (where cancelled and not done), coalesce(sum(charge) filter (where done or cancelled), 0),
    count(*) filter (where not done and not cancelled), coalesce(sum(merqt_fee) filter (where not done and not cancelled), 0)
  from paid
$function$;
revoke all on function public.escrow_earnings() from public, anon, authenticated;
grant execute on function public.escrow_earnings() to service_role;

commit;
