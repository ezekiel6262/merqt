alter table posts add column edited_at timestamptz;

create policy "posts_author_update" on posts
for update
using (
  author_user_id in (select id from users where clerk_id = auth.jwt()->>'sub')
  and created_at > now() - interval '20 minutes'
)
with check (
  author_user_id in (select id from users where clerk_id = auth.jwt()->>'sub')
);
