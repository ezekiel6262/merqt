alter table sellers add column deactivated_at timestamptz;

-- Mirrors the existing guard_seller_identity_change trigger's logic: block
-- deactivating while any order for this seller is non-terminal or disputed,
-- so a seller can't vanish mid-transaction.
create or replace function public.guard_seller_deactivation()
returns trigger as $$
begin
  if new.deactivated_at is not null and old.deactivated_at is null then
    if exists (
      select 1 from public.orders o
      where o.seller_id = new.id
        and o.status not in ('delivered', 'completed', 'cancelled')
      union
      select 1 from public.orders o
      where o.seller_id = new.id and o.dispute_status = 'reported'
    ) then
      raise exception 'You have active or disputed orders - resolve them before deactivating your business';
    end if;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists guard_seller_deactivation on public.sellers;
create trigger guard_seller_deactivation
  before update on public.sellers
  for each row execute function public.guard_seller_deactivation();
