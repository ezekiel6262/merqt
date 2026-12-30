-- Stops anyone reading users' emails and Premium billing details.
--
-- users_public_read is using (true), which is right for names and profiles
-- but also exposed every other column, even signed out. Row policies can't
-- hide columns, but column grants can.
--
-- This is an allow list, so a column added to users later stays private
-- until it is granted here on purpose.
--
-- Private: email, premium_status, premium_subscription_code,
-- premium_customer_code, premium_email_token, premium_current_period_end.
--
-- Kept readable for a reason: clerk_id is used by nearly every row policy,
-- and max_businesses by enforce_business_limit(); both run with the caller's
-- own privileges. latitude/longitude are only stored, rounded to ~1km, while
-- someone has opted in to sharing them.
--
-- Run this right before deploying the matching app code: the old code's
-- select('*') on users fails once this is in place.

begin;

revoke select on public.users from public, anon, authenticated;

grant select (
  id, clerk_id, name, avatar_url, role, created_at, slug, bio, max_businesses,
  cover_photo_url, name_changed_at, previous_name, previous_name_until,
  slug_changed_at, network_visible, order_count, latitude, longitude,
  location_visible, headline, skills, years_experience, certifications,
  service_radius_km, reputation_score, reputation_tier
) on public.users to anon, authenticated;

commit;
