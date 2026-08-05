-- Buyer order count on the public /u/[handle] profile needs to be visible to
-- any viewer, but `orders` RLS restricts reads to the buyer or seller
-- involved - a live count query from another viewer's session would always
-- return 0. Denormalize onto users.order_count instead, recalculated by a
-- trigger (which runs with table-owner privileges and so isn't subject to
-- the caller's RLS), same pattern as sellers.order_count.

alter table users add column order_count integer not null default 0;

create or replace function public.update_buyer_order_count()
returns trigger as $$
begin
  update users set
    order_count = (
      select count(*) from orders
      where buyer_id = new.buyer_id
        and status in ('delivered', 'completed')
    )
  where id = new.buyer_id;
  return new;
end;
$$ language plpgsql;

drop trigger if exists after_order_status_change_buyer_stats on public.orders;
create trigger after_order_status_change_buyer_stats
  after insert or update of status on public.orders
  for each row execute function public.update_buyer_order_count();

-- One-time backfill for orders that already existed before this trigger.
update users u set order_count = (
  select count(*) from orders o
  where o.buyer_id = u.id and o.status in ('delivered', 'completed')
);
