-- Once a seller is verified, buyers trust that verified identity - a name
-- change or deactivation after verification would let a verified business
-- quietly rebrand or vanish while keeping the trust badge's history. Locks
-- both actions for verified sellers; unverified sellers are unaffected and
-- keep the existing 30-day cooldown + active-order guard from
-- merqt-identity-change-migration.sql.

create or replace function public.guard_seller_identity_change()
returns trigger as $$
begin
  if new.business_name is distinct from old.business_name or new.slug is distinct from old.slug then
    if old.verified then
      raise exception 'Verified businesses cannot change their name or profile link - contact support if you need this changed';
    end if;
  end if;

  if new.business_name is distinct from old.business_name then
    if old.business_name_changed_at is not null and old.business_name_changed_at > now() - interval '30 days' then
      raise exception 'You can change your business name once every 30 days';
    end if;

    if exists (
      select 1 from public.orders
      where seller_id = old.id
        and (status not in ('delivered', 'completed', 'cancelled') or dispute_status = 'reported')
    ) then
      raise exception 'You cannot change your business name while you have an active order or open dispute';
    end if;

    new.previous_business_name := old.business_name;
    new.previous_business_name_until := now() + interval '14 days';
    new.business_name_changed_at := now();
  end if;

  if new.slug is distinct from old.slug then
    if old.slug_changed_at is not null and old.slug_changed_at > now() - interval '30 days' then
      raise exception 'You can change your business link once every 30 days';
    end if;
    new.slug_changed_at := now();
  end if;

  return new;
end;
$$ language plpgsql;

create or replace function public.guard_seller_deactivation()
returns trigger as $$
begin
  if new.deactivated_at is not null and old.deactivated_at is null then
    if old.verified then
      raise exception 'Verified businesses cannot be deactivated - contact support if you need this';
    end if;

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
