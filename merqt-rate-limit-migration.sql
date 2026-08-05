-- Lightweight best-effort rate limiting for public Gemini-backed routes
-- (currently: concierge search). Fixed window per key, checked/incremented
-- from the service-role backend only - no RLS policies needed since the
-- client never touches this table directly.
create table agent_rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 1
);

alter table agent_rate_limits enable row level security;
