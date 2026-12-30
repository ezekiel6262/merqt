-- Either side of a chat could rewrite the other's messages, because marking a
-- message as read needs permission to update it. Allow that one change only.

begin;

revoke update on public.messages from anon, authenticated;
grant update (read_at) on public.messages to authenticated;

commit;
