-- Buyer coordinates are only ever stored while location_visible is true -
-- the app clears both to null the moment sharing is turned off. This means
-- an opted-out buyer has nothing stored to leak even via a raw API call,
-- which matters since `users` already has a fully-public read policy and
-- Postgres RLS can't restrict visibility per-column.

alter table users
  add column latitude numeric(9,6),
  add column longitude numeric(9,6),
  add column location_visible boolean not null default false;
