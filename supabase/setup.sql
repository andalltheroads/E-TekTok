-- E-TekTok: Konten + Lernstatistik. Einmal im Supabase SQL-Editor ausführen.
-- Vorher: Authentication > Sign In / Providers > Email: "Confirm email" AUSschalten.

-- 1) Einstellungen (nur serverseitig lesbar, keine Policy = kein Zugriff aus der App)
create table if not exists public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
insert into public.app_config(key, value) values ('invite_code', 'HIER-CODE-AENDERN')
  on conflict (key) do nothing;

-- 2) Profile und Statistik
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9._-]{3,30}$'),
  display_name text check (char_length(display_name) <= 40),
  role text not null default 'azubi' check (role in ('azubi','ausbilder')),
  created_at timestamptz not null default now()
);
-- Eigener App-Fortschritt: NUR der Azubi selbst liest/schreibt (auch der Ausbilder nicht)
create table if not exists public.progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 200000),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.progress enable row level security;

create or replace function public.is_ausbilder() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'ausbilder');
$$;

-- Rollen kann niemand aus der App ändern (keine Update-Policy auf profiles).
drop policy if exists "fortschritt lesen" on public.progress;
create policy "fortschritt lesen" on public.progress for select to authenticated using (user_id = auth.uid());
drop policy if exists "fortschritt anlegen" on public.progress;
create policy "fortschritt anlegen" on public.progress for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "fortschritt aendern" on public.progress;
create policy "fortschritt aendern" on public.progress for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Nutzung nur als Tagessumme. pings merkt sich pro Person nur den letzten Tag (für die Zählung, für niemanden lesbar).
create table if not exists public.usage_daily (day date primary key, users int not null default 0);
create table if not exists public.pings (user_id uuid primary key references auth.users(id) on delete cascade, last_day date not null);
alter table public.usage_daily enable row level security;
alter table public.pings enable row level security;
create or replace function public.ping() returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Europe/Berlin')::date;
begin
  if auth.uid() is null then return; end if;
  insert into public.pings(user_id, last_day) values (auth.uid(), d)
    on conflict (user_id) do update set last_day = d where public.pings.last_day < d;
  if found then
    insert into public.usage_daily(day, users) values (d, 1) on conflict (day) do update set users = public.usage_daily.users + 1;
  end if;
end $$;
create or replace function public.usage_stats() returns table(day date, users int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_ausbilder() then raise exception 'nur für Ausbilder'; end if;
  return query select u.day, u.users from public.usage_daily u where u.day > now()::date - 60 order by u.day;
end $$;
revoke all on function public.ping() from public, anon;
revoke all on function public.usage_stats() from public, anon;
grant execute on function public.ping() to authenticated;
grant execute on function public.usage_stats() to authenticated;

-- "Versteh ich nicht": freiwillig, user_id leer = anonym. Nur der Ausbilder liest.
create table if not exists public.unclear (
  id bigint generated always as identity primary key,
  topic text not null check (char_length(topic) <= 60),
  card_id text check (char_length(card_id) <= 60),
  note text check (char_length(note) <= 500),
  user_id uuid references auth.users(id) on delete set null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.unclear enable row level security;
drop policy if exists "unklar melden" on public.unclear;
create policy "unklar melden" on public.unclear for insert to authenticated
  with check ((user_id is null or user_id = auth.uid()) and done = false);
drop policy if exists "unklar lesen" on public.unclear;
create policy "unklar lesen" on public.unclear for select to authenticated using (public.is_ausbilder());
drop policy if exists "unklar abhaken" on public.unclear;
create policy "unklar abhaken" on public.unclear for update to authenticated using (public.is_ausbilder()) with check (public.is_ausbilder());
drop policy if exists "unklar loeschen" on public.unclear;
create policy "unklar loeschen" on public.unclear for delete to authenticated using (public.is_ausbilder());

-- Aufräumen: alte Detail-Statistik aus der ersten Version entfernen, falls vorhanden
drop table if exists public.stats;

-- 3) Registrierung nur mit Einladungscode; Code wird nicht gespeichert
create or replace function public.check_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_user_meta_data->>'invite', '') <> (select value from public.app_config where key = 'invite_code') then
    raise exception 'Einladungscode falsch';
  end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'invite';
  return new;
end $$;
drop trigger if exists etektok_check_invite on auth.users;
create trigger etektok_check_invite before insert on auth.users
  for each row execute function public.check_invite();

create or replace function public.create_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, username, display_name)
  values (new.id, lower(new.raw_user_meta_data->>'username'), nullif(trim(new.raw_user_meta_data->>'display_name'), ''));
  return new;
end $$;
drop trigger if exists etektok_create_profile on auth.users;
create trigger etektok_create_profile after insert on auth.users
  for each row execute function public.create_profile();

-- 4) Ausbilder kann Azubi-Passwörter zurücksetzen (Azubis haben keine echte E-Mail)
create or replace function public.reset_azubi_password(p_username text, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if not public.is_ausbilder() then raise exception 'nur für Ausbilder'; end if;
  if char_length(p_password) < 8 then raise exception 'Passwort zu kurz'; end if;
  select id into v_id from public.profiles where username = lower(p_username) and role = 'azubi';
  if v_id is null then raise exception 'Azubi nicht gefunden'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = v_id;
end $$;
revoke all on function public.reset_azubi_password(text, text) from public, anon;
grant execute on function public.reset_azubi_password(text, text) to authenticated;
revoke all on function public.check_invite() from public, anon, authenticated;
revoke all on function public.create_profile() from public, anon, authenticated;

-- 5) Liken, Kommentieren, Teilen (unter allen angemeldeten Azubis)
-- Namen (Benutzername/Vorname) sind für alle Angemeldeten sichtbar, Statistiken bleiben privat.
drop policy if exists "profil lesen" on public.profiles;
create policy "profil lesen" on public.profiles for select to authenticated using (true);

create table if not exists public.likes (
  card_id text not null check (char_length(card_id) <= 60),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (card_id, user_id)
);
create table if not exists public.comments (
  id bigint generated always as identity primary key,
  card_id text not null check (char_length(card_id) <= 60),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 300),
  reported boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists comments_card on public.comments(card_id, created_at);
create table if not exists public.shares (
  id bigint generated always as identity primary key,
  card_id text not null check (char_length(card_id) <= 60),
  from_user uuid not null default auth.uid() references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  note text check (char_length(note) <= 100),
  seen boolean not null default false,
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
create index if not exists shares_to on public.shares(to_user, seen);
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.shares enable row level security;

drop policy if exists "likes lesen" on public.likes;
create policy "likes lesen" on public.likes for select to authenticated using (true);
drop policy if exists "likes setzen" on public.likes;
create policy "likes setzen" on public.likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "likes entfernen" on public.likes;
create policy "likes entfernen" on public.likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists "kommentare lesen" on public.comments;
create policy "kommentare lesen" on public.comments for select to authenticated using (true);
drop policy if exists "kommentare schreiben" on public.comments;
create policy "kommentare schreiben" on public.comments for insert to authenticated with check (user_id = auth.uid() and reported = false);
drop policy if exists "kommentare loeschen" on public.comments;
create policy "kommentare loeschen" on public.comments for delete to authenticated using (user_id = auth.uid() or public.is_ausbilder());
revoke update on public.comments from anon, authenticated;

drop policy if exists "geteilt lesen" on public.shares;
create policy "geteilt lesen" on public.shares for select to authenticated using (from_user = auth.uid() or to_user = auth.uid());
drop policy if exists "teilen" on public.shares;
create policy "teilen" on public.shares for insert to authenticated with check (from_user = auth.uid() and seen = false);
drop policy if exists "geteilt gesehen" on public.shares;
create policy "geteilt gesehen" on public.shares for update to authenticated using (to_user = auth.uid()) with check (to_user = auth.uid());
drop policy if exists "geteilt loeschen" on public.shares;
create policy "geteilt loeschen" on public.shares for delete to authenticated using (from_user = auth.uid() or to_user = auth.uid());
revoke update on public.shares from anon, authenticated;
grant update (seen) on public.shares to authenticated;

-- Spam-Bremse: max. 5 Kommentare und 20 Teilungen pro Minute und Person
create or replace function public.rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if tg_table_name = 'comments' then
    select count(*) into n from public.comments where user_id = new.user_id and created_at > now() - interval '1 minute';
    if n >= 5 then raise exception 'Zu viele Kommentare, kurz warten'; end if;
  else
    select count(*) into n from public.shares where from_user = new.from_user and created_at > now() - interval '1 minute';
    if n >= 20 then raise exception 'Zu oft geteilt, kurz warten'; end if;
  end if;
  return new;
end $$;
drop trigger if exists etektok_rate_comments on public.comments;
create trigger etektok_rate_comments before insert on public.comments for each row execute function public.rate_limit();
drop trigger if exists etektok_rate_shares on public.shares;
create trigger etektok_rate_shares before insert on public.shares for each row execute function public.rate_limit();
revoke all on function public.rate_limit() from public, anon, authenticated;

-- Kommentar melden (jeder Angemeldete), Ausbilder sieht Meldungen im Dashboard und löscht
create or replace function public.report_comment(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update public.comments set reported = true where id = p_id and auth.uid() is not null;
$$;
-- Ausbilder: Meldung verwerfen (Kommentar bleibt)
create or replace function public.clear_report(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_ausbilder() then raise exception 'nur für Ausbilder'; end if;
  update public.comments set reported = false where id = p_id;
end $$;
revoke all on function public.report_comment(bigint) from public, anon;
revoke all on function public.clear_report(bigint) from public, anon;
grant execute on function public.report_comment(bigint) to authenticated;
grant execute on function public.clear_report(bigint) to authenticated;

-- Zähler für alle Karten auf einmal + Trend für den Viral-Feed
-- trend: Likes (1) und Kommentare (2) der ANDEREN, frische Aktivität zählt mehr (Halbwertszeit ca. 1 Tag)
drop function if exists public.card_counts();
create or replace function public.card_counts() returns table(card_id text, likes bigint, comments bigint, trend double precision)
language sql stable security invoker set search_path = public as $$
  with ev as (
    select card_id, user_id, created_at, 1.0 w, 'l' k from public.likes
    union all
    select card_id, user_id, created_at, 2.0 w, 'c' k from public.comments
  )
  select card_id,
    count(*) filter (where k = 'l'),
    count(*) filter (where k = 'c'),
    coalesce(sum(w * exp(-extract(epoch from (now() - created_at)) / 124650.0)) filter (where user_id <> auth.uid()), 0)::double precision
  from ev group by card_id;
$$;
revoke all on function public.card_counts() from public, anon;
grant execute on function public.card_counts() to authenticated;

-- Einladungscode für den Ausbilder lesen/ändern (Einladungslink im Ausbilder-Bereich)
create or replace function public.get_invite_code() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_ausbilder() then raise exception 'nur für Ausbilder'; end if;
  return (select value from public.app_config where key = 'invite_code');
end $$;
create or replace function public.set_invite_code(p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_ausbilder() then raise exception 'nur für Ausbilder'; end if;
  if char_length(trim(p_code)) < 6 then raise exception 'Code zu kurz (mind. 6 Zeichen)'; end if;
  update public.app_config set value = trim(p_code) where key = 'invite_code';
end $$;
revoke all on function public.get_invite_code() from public, anon;
revoke all on function public.set_invite_code(text) from public, anon;
grant execute on function public.get_invite_code() to authenticated;
grant execute on function public.set_invite_code(text) to authenticated;

-- 6) NACHDEM du dich selbst in der App registriert hast: dich zum Ausbilder machen
-- update public.profiles set role = 'ausbilder' where username = 'DEIN-BENUTZERNAME';

-- Azubi löschen (z. B. nach Ausbildungsende, DSGVO): Authentication > Users > Benutzer löschen.
-- Profil und Statistik werden automatisch mitgelöscht.
