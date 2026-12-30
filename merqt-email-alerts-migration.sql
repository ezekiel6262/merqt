-- Email alerts. When something needs a person's attention, the database puts
-- an alert in a queue, and once a minute asks the app to send what is due.
-- Only adds things. Nothing is sent until the app has a RESEND_API_KEY.
-- Run before deploying the matching app code.

begin;

-- What each person wants emails about. No row means everything is on.
create table public.email_preferences (
  user_id uuid primary key references public.users(id) on delete cascade,
  messages boolean not null default true,
  orders boolean not null default true,
  matches boolean not null default true,
  -- Lets the link in an email turn alerts off without signing in.
  unsubscribe_token uuid not null default gen_random_uuid() unique
);
alter table public.email_preferences enable row level security;
revoke all on public.email_preferences from anon, authenticated;
grant select (user_id, messages, orders, matches) on public.email_preferences to authenticated;
grant insert (user_id, messages, orders, matches) on public.email_preferences to authenticated;
grant update (user_id, messages, orders, matches) on public.email_preferences to authenticated;
create policy email_preferences_own on public.email_preferences for all to authenticated
  using (user_id in (select id from public.users where clerk_id = auth.jwt() ->> 'sub'))
  with check (user_id in (select id from public.users where clerk_id = auth.jwt() ->> 'sub'));

create table public.email_alerts (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.users(id) on delete cascade,
  -- Which preference switch this belongs to.
  topic text not null check (topic in ('messages', 'orders', 'matches')),
  type text not null,
  actor_name text not null,
  link text not null,
  conversation_id uuid references public.conversations(id) on delete cascade,
  dedupe_key text not null,
  send_after timestamptz not null default now(),
  claimed_until timestamptz,
  attempts integer not null default 0,
  outcome text check (outcome in ('sent', 'skipped', 'failed')),
  detail text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_alerts_due on public.email_alerts (send_after) where outcome is null;
create index email_alerts_dedupe on public.email_alerts (dedupe_key, created_at desc);
create index email_alerts_recipient on public.email_alerts (recipient_user_id, created_at desc);
alter table public.email_alerts enable row level security;
revoke all on public.email_alerts from anon, authenticated;

-- The password the database uses when it asks the app to send. Made here, so
-- there is nothing to copy around.
create table public.email_sender_secret (
  only_row boolean primary key default true check (only_row),
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.email_sender_secret default values;
alter table public.email_sender_secret enable row level security;
revoke all on public.email_sender_secret from anon, authenticated;

-- Never raises: a problem with an alert must not stop the order or message.
create function public.queue_email_alert(
  p_recipient uuid, p_actor uuid, p_topic text, p_type text, p_actor_name text, p_link text,
  p_dedupe text, p_quiet interval default '1 day', p_delay interval default '0', p_conversation uuid default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  daily_limit integer := case when p_topic = 'orders' then 60 else 20 end;
begin
  if p_recipient is null or p_recipient is not distinct from p_actor then return; end if;
  if exists (
    select 1 from email_alerts where dedupe_key = p_dedupe
      and created_at > now() - p_quiet and outcome is distinct from 'skipped'
  ) then return; end if;
  if (select count(*) from email_alerts where recipient_user_id = p_recipient and topic = p_topic
        and created_at > now() - interval '1 day' and outcome is distinct from 'skipped') >= daily_limit then
    return;
  end if;
  insert into email_alerts (recipient_user_id, topic, type, actor_name, link, conversation_id, dedupe_key, send_after)
  values (p_recipient, p_topic, p_type, left(coalesce(nullif(trim(p_actor_name), ''), 'Someone'), 80),
          p_link, p_conversation, p_dedupe, now() + p_delay);
exception when others then
  raise warning 'email alert not queued: %', sqlerrm;
end;
$$;

-- Waits five minutes, so someone reading the chat right now gets no email, and
-- sends one email per unread chat rather than one per message.
create function public.email_on_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c record;
  recipient uuid;
  sender_name text;
begin
  select co.buyer_id, s.user_id as owner_id, s.business_name, b.name as buyer_name into c
  from conversations co join sellers s on s.id = co.seller_id join users b on b.id = co.buyer_id
  where co.id = new.conversation_id;
  if new.sender_user_id = c.owner_id then
    recipient := c.buyer_id; sender_name := c.business_name;
  else
    recipient := c.owner_id; sender_name := c.buyer_name;
  end if;

  -- Answering a request sends its own email, and also posts a greeting.
  if exists (select 1 from email_alerts where recipient_user_id = recipient and type = 'request_response'
               and dedupe_key like 'request:%:' || new.sender_user_id
               and created_at > now() - interval '2 minutes') then
    return null;
  end if;
  -- One is already waiting, and will cover this message too.
  if exists (select 1 from email_alerts where outcome is null
               and dedupe_key = 'message:' || new.conversation_id || ':' || recipient) then
    return null;
  end if;
  -- Still unread since the last email, so they already know.
  if exists (select 1 from email_alerts a join messages m on m.conversation_id = a.conversation_id
             where a.dedupe_key = 'message:' || new.conversation_id || ':' || recipient and a.outcome = 'sent'
               and m.sender_user_id <> recipient and m.read_at is null and m.created_at <= a.sent_at) then
    return null;
  end if;

  perform queue_email_alert(recipient, new.sender_user_id, 'messages', 'message', sender_name,
    '/activity?tab=messages&convo=' || new.conversation_id,
    'message:' || new.conversation_id || ':' || recipient, interval '0', interval '5 minutes', new.conversation_id);
  return null;
exception when others then
  raise warning 'email alert not queued: %', sqlerrm;
  return null;
end;
$$;
create trigger email_on_message after insert on public.messages
  for each row execute function public.email_on_message();

create function public.email_on_order() returns trigger
language plpgsql security definer set search_path = public as $$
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
     or (tg_op = 'UPDATE' and new.payment_status = 'paid' and old.payment_status is distinct from 'paid') then
    perform queue_email_alert(owner_id, new.buyer_id, 'orders', 'order_new', client, sell, 'order_new:' || new.id);
  end if;
  if tg_op = 'INSERT' then return null; end if;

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
$$;
create trigger email_on_order after insert or update on public.orders
  for each row execute function public.email_on_order();

create function public.email_on_offer() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  owner_id uuid;
  business text;
begin
  select user_id, business_name into owner_id, business from sellers where id = new.seller_id;
  if tg_op = 'INSERT' then
    perform queue_email_alert(owner_id, new.buyer_id, 'orders', 'offer_new',
      (select name from users where id = new.buyer_id), '/dashboard/orders', 'offer:' || new.id);
  elsif new.status in ('accepted', 'declined') and new.status is distinct from old.status then
    perform queue_email_alert(new.buyer_id, owner_id, 'orders', 'offer_' || new.status, business, '/activity',
      'offer_' || new.status || ':' || new.id);
  end if;
  return null;
exception when others then
  raise warning 'email alert not queued: %', sqlerrm;
  return null;
end;
$$;
create trigger email_on_offer after insert or update on public.offers
  for each row execute function public.email_on_offer();

-- Likes, follows and comments stay in the app only.
create function public.email_on_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  person record;
  business text;
begin
  select name, slug into person from users where id = new.actor_user_id;
  select business_name into business from sellers where id = new.actor_seller_id;
  if new.type = 'request_accepted' then
    perform queue_email_alert(new.recipient_user_id, new.actor_user_id, 'messages', 'request_response',
      coalesce(business, person.name), '/activity?tab=messages', 'request:' || new.request_id || ':' || new.actor_user_id);
  elsif new.type = 'project_confirmation_requested' then
    perform queue_email_alert(new.recipient_user_id, new.actor_user_id, 'orders', 'project_confirmation', person.name,
      coalesce('/u/' || person.slug, '/activity'), 'project:' || new.project_id);
  elsif new.type = 'business_match' then
    perform queue_email_alert(new.recipient_user_id, new.actor_user_id, 'matches', 'business_match',
      coalesce(business, person.name), '/network/business', 'match:' || new.recipient_user_id);
  end if;
  return null;
exception when others then
  raise warning 'email alert not queued: %', sqlerrm;
  return null;
end;
$$;
create trigger email_on_notification after insert on public.notifications
  for each row execute function public.email_on_notification();

-- Hands the app the alerts to send now, after dropping any that no longer
-- matter. Each is held for five minutes so two runs never send the same one.
create function public.claim_email_alerts(p_limit integer default 20)
returns table (id uuid, clerk_id text, topic text, type text, actor_name text, link text, unsubscribe_token uuid)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  delete from email_alerts where created_at < now() - interval '90 days';

  update email_alerts a set outcome = 'skipped', detail = 'too old'
  where a.outcome is null and a.created_at < now() - interval '1 day';
  update email_alerts a set outcome = 'failed', detail = coalesce(a.detail, 'too many attempts')
  where a.outcome is null and a.attempts >= 6 and coalesce(a.claimed_until, now()) <= now();
  update email_alerts a set outcome = 'skipped', detail = 'turned off'
  from email_preferences p
  where a.outcome is null and p.user_id = a.recipient_user_id
    and not case a.topic when 'messages' then p.messages when 'orders' then p.orders else p.matches end;
  update email_alerts a set outcome = 'skipped', detail = 'already read'
  where a.outcome is null and a.type = 'message' and a.send_after <= now()
    and not exists (select 1 from messages m where m.conversation_id = a.conversation_id
                      and m.sender_user_id <> a.recipient_user_id and m.read_at is null);

  return query
  with due as (
    select a.id from email_alerts a
    where a.outcome is null and a.send_after <= now() and (a.claimed_until is null or a.claimed_until <= now())
    order by a.created_at limit least(p_limit, 50) for update skip locked
  ), claimed as (
    update email_alerts a set claimed_until = now() + interval '5 minutes', attempts = a.attempts + 1
    from due where a.id = due.id returning a.*
  ), prefs as (
    insert into email_preferences (user_id) select distinct recipient_user_id from claimed
    on conflict (user_id) do update set user_id = excluded.user_id
    returning user_id, unsubscribe_token
  )
  select c.id, u.clerk_id, c.topic, c.type, c.actor_name, c.link, p.unsubscribe_token
  from claimed c join users u on u.id = c.recipient_user_id join prefs p on p.user_id = c.recipient_user_id
  order by c.created_at;
end;
$$;

revoke all on function public.queue_email_alert(uuid, uuid, text, text, text, text, text, interval, interval, uuid),
  public.claim_email_alerts(integer), public.email_on_message(), public.email_on_order(),
  public.email_on_offer(), public.email_on_notification() from public, anon, authenticated;
grant execute on function public.claim_email_alerts(integer) to service_role;
grant all on public.email_alerts, public.email_preferences, public.email_sender_secret to service_role;

-- The once-a-minute check. It only calls the app when something is due.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create function public.send_due_email_alerts() returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from email_alerts where outcome is null and send_after <= now()
               and (claimed_until is null or claimed_until <= now())) then
    perform net.http_post(
      url := 'https://merqt.com/api/emails/send',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select secret from email_sender_secret)),
      body := '{}'::jsonb, timeout_milliseconds := 30000);
  end if;
end;
$$;
revoke all on function public.send_due_email_alerts() from public, anon, authenticated;
select cron.schedule('send-email-alerts', '* * * * *', 'select public.send_due_email_alerts()');
select cron.schedule('trim-cron-history', '17 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);

commit;
