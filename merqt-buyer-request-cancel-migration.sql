-- Lets buyers cancel their own request at any time, and closes a gap found
-- while wiring that up: the previous single buyer_requests_update policy's
-- USING clause matched every unclaimed request for ANY signed-in user (not
-- just the buyer or a claiming seller), and had no WITH CHECK at all, so a
-- malicious client could already rewrite fields on someone else's open
-- request. Splitting into a buyer-owns-the-row policy and a narrowly scoped
-- seller-claim policy closes that. The buyer_id-immutable trigger is a
-- backstop against a Postgres RLS subtlety: WITH CHECK clauses from all
-- applicable policies are OR'd together, so without it a seller's claim
-- update could otherwise also satisfy the buyer policy's check by rewriting
-- buyer_id to themselves.

create or replace function public.buyer_requests_buyer_id_immutable()
returns trigger as $$
begin
  if new.buyer_id <> old.buyer_id then
    raise exception 'buyer_id cannot be changed';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists buyer_requests_buyer_id_immutable on public.buyer_requests;
create trigger buyer_requests_buyer_id_immutable
  before update on public.buyer_requests
  for each row execute function public.buyer_requests_buyer_id_immutable();

drop policy if exists buyer_requests_update on buyer_requests;

create policy buyer_requests_buyer_update on buyer_requests
  for update
  using (buyer_id in (select id from users where clerk_id = auth.jwt()->>'sub'))
  with check (buyer_id in (select id from users where clerk_id = auth.jwt()->>'sub'));

create policy buyer_requests_seller_claim on buyer_requests
  for update
  using (responding_seller_id is null)
  with check (
    status = 'responded'
    and responding_seller_id in (
      select s.id from sellers s join users u on u.id = s.user_id
      where u.clerk_id = auth.jwt()->>'sub'
    )
  );
