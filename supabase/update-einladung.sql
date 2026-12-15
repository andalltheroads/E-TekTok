-- E-TekTok Update 15.12.2026: Einladungslink im Ausbilder-Bereich.
-- Einmal im Supabase SQL Editor ausführen (ist auch in setup.sql enthalten).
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
