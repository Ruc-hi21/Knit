-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Letters arrive already encrypted. The key is never sent here, so nobody with
-- access to this database can read them, including the project owner.
-- The table is closed to the public. Visitors can only use the five functions below.

create table if not exists public.letters (
  id         text primary key,
  owner_hash text not null,
  -- v1.<salt>.<iv>.<ciphertext>: refuses anything that isn't an encrypted box
  box        text not null check (
    char_length(box) between 1400 and 40000
    and box ~ '^v1\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$'
  ),
  created_at timestamptz not null default now(),
  -- Three weeks from the first save. Editing doesn't extend it.
  expires_at timestamptz not null default now() + interval '21 days'
);
create index if not exists letters_owner on public.letters (owner_hash);
create index if not exists letters_expiry on public.letters (expires_at);

alter table public.letters enable row level security;
revoke all on public.letters from public, anon, authenticated;

-- Each browser proves ownership with a random token. Only its hash is stored.
create or replace function public.letter_owner(p_key text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_key is null or char_length(p_key) <> 43 then raise exception 'bad_key'; end if;
  return encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
end $$;

create or replace function public.create_letter(p_key text, p_box text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_owner text := public.letter_owner(p_key);
  v_id text := translate(substr(encode(uuid_send(gen_random_uuid()), 'base64'), 1, 10), '+/', '-_');
begin
  delete from public.letters where expires_at <= now();   -- backup for the hourly job below
  perform pg_advisory_xact_lock(hashtext(v_owner));
  if (select count(*) from public.letters where owner_hash = v_owner) >= 5 then
    raise exception 'shelf_full';
  end if;
  insert into public.letters (id, owner_hash, box) values (v_id, v_owner, p_box);
  return v_id;
end $$;

create or replace function public.get_letter(p_id text)
returns table (id text, box text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.id, l.box, l.expires_at from public.letters l where l.id = p_id and l.expires_at > now();
$$;

create or replace function public.list_letters(p_key text)
returns table (id text, box text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.id, l.box, l.expires_at from public.letters l
  where l.owner_hash = public.letter_owner(p_key) and l.expires_at > now() order by l.created_at;
$$;

create or replace function public.update_letter(p_key text, p_id text, p_box text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.letters set box = p_box
  where letters.id = p_id and owner_hash = public.letter_owner(p_key) and expires_at > now();
  return found;
end $$;

create or replace function public.delete_letter(p_key text, p_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.letters where letters.id = p_id and owner_hash = public.letter_owner(p_key);
  return found;
end $$;

revoke execute on function
  public.letter_owner(text), public.create_letter(text, text), public.get_letter(text),
  public.list_letters(text), public.update_letter(text, text, text), public.delete_letter(text, text)
from public, anon, authenticated;

grant execute on function
  public.create_letter(text, text), public.get_letter(text), public.list_letters(text),
  public.update_letter(text, text, text), public.delete_letter(text, text)
to anon, authenticated;

-- Really delete expired letters, every hour. Running this file again just updates the job.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('delete-expired-letters', '17 * * * *', 'delete from public.letters where expires_at <= now()');
exception when others then
  raise warning 'Hourly clean-up was not set up (%). Expired letters stay unreadable and are deleted when the next letter is saved.', sqlerrm;
end $$;
