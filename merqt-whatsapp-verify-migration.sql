-- Shows whether a business has proved its WhatsApp number is theirs.
-- They prove it by sending Merqt a one-time code from that number.
begin;

alter table public.sellers add column if not exists whatsapp_verified_at timestamptz;

-- One open check per business. Only Merqt's own server can read or write it.
create table if not exists public.whatsapp_checks (
  seller_id uuid primary key references public.sellers(id) on delete cascade,
  number text not null,
  code text not null unique,
  expires_at timestamptz not null,
  problem text check (problem in ('different_number', 'hidden_number'))
);
alter table public.whatsapp_checks enable row level security;
revoke all on public.whatsapp_checks from anon, authenticated;
grant select, insert, update, delete on public.whatsapp_checks to service_role;

create or replace function public.guard_whatsapp_verified()
returns trigger language plpgsql set search_path to 'public'
as $function$
begin
  if tg_op = 'UPDATE' and new.whatsapp is distinct from old.whatsapp then
    -- A new number has to be proved again.
    new.whatsapp_verified_at := null;
  elsif current_user in ('anon', 'authenticated')
        and new.whatsapp_verified_at is distinct from (case when tg_op = 'UPDATE' then old.whatsapp_verified_at end) then
    raise exception 'This field can only be changed by Merqt';
  end if;
  return new;
end;
$function$;
drop trigger if exists guard_whatsapp_verified on public.sellers;
create trigger guard_whatsapp_verified before insert or update on public.sellers
  for each row execute function public.guard_whatsapp_verified();

commit;
