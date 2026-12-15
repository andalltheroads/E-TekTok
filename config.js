/* E-TekTok Server-Konfiguration.
 * supabaseUrl und supabaseKey stehen in Supabase unter Project Settings > API (Project URL, "anon"/"publishable" Key).
 * Der Key ist absichtlich öffentlich; geschützt wird über die Zugriffsregeln in supabase/setup.sql.
 * NIE den "service_role"/"secret" Key hier eintragen.
 * Leer lassen = App läuft ohne Konten, Fortschritt nur lokal im Browser. */
window.ETT_CONFIG = {
  supabaseUrl: 'https://mudpfistomtumykmwdaf.supabase.co',
  supabaseKey: 'sb_publishable_ZBC-XQwEW9doUopWwpkV_A_vhIO06pm',
  emailDomain: 'azubi.etektok.app' // interne Fake-Adressen (benutzername@...), es werden keine Mails verschickt
};
