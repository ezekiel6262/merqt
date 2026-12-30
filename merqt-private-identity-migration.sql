-- Makes identity documents private, and makes "verified" something only
-- Merqt can grant.
--
-- Before this: documents were uploaded to a public Cloudinary folder and the
-- link was stored on sellers, which anyone can read in full ("sellers public
-- read" is using (true)). Owners could also set sellers.verified themselves
-- through the REST API, because "sellers update own" has no column limits.
--
-- Run this right before deploying the matching app code: the new code needs
-- the table and bucket below, the old code needs the columns dropped here.

begin;

-- Existing documents would need their files moved by hand, so stop rather
-- than drop links to them. There were none when this was written.
do $$
begin
  if exists (select 1 from public.sellers where identity_document_url is not null) then
    raise exception 'Some sellers have identity documents on file - move those files to the private bucket before running this';
  end if;
end $$;

create table public.seller_identity_documents (
  seller_id uuid primary key references public.sellers(id) on delete cascade,
  storage_path text,
  rejection_reason text,
  uploaded_at timestamptz not null default now()
);

alter table public.seller_identity_documents enable row level security;

-- Owners may read why they were rejected, and nothing else. storage_path is
-- service-role only, and no client can write here at all.
revoke all on public.seller_identity_documents from anon, authenticated;
grant select (seller_id, rejection_reason) on public.seller_identity_documents to authenticated;
grant all on public.seller_identity_documents to service_role;

create policy "Owners can read their rejection reason"
  on public.seller_identity_documents for select to authenticated
  using (seller_id in (
    select s.id from public.sellers s
    join public.users u on u.id = s.user_id
    where u.clerk_id = auth.jwt() ->> 'sub'
  ));

insert into public.seller_identity_documents (seller_id, rejection_reason)
select id, identity_rejection_reason from public.sellers
where identity_rejection_reason is not null;

alter table public.sellers
  drop column identity_document_url,
  drop column identity_rejection_reason;

-- Private bucket with no storage policies: files are only reachable through
-- short-lived links the server signs with the service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identity-documents', 'identity-documents', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- rating/order_count/completion_rate are deliberately not guarded here:
-- update_seller_stats() writes them with the caller's own privileges, so
-- blocking them would break order updates until that function changes.
create or replace function public.protect_seller_verification()
returns trigger as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.verified or new.identity_status <> 'none' or new.tier <> 'free' then
      raise exception 'This field can only be changed by Merqt';
    end if;
  elsif new.verified is distinct from old.verified
     or new.identity_status is distinct from old.identity_status
     or new.tier is distinct from old.tier then
    raise exception 'This field can only be changed by Merqt';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger protect_seller_verification
  before insert or update on public.sellers
  for each row execute function public.protect_seller_verification();

commit;
