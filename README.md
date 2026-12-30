# E-TekTok

Lern-App im Kurzvideo-Stil für Auszubildende zum IT-System-Elektroniker. Läuft im Browser (GitHub Pages), installierbar als App.

- `index.html`: die App (Feed, Themen, Quiz, Üben)
- `lab.js`: Übungs-Lab: Infoseite IP & Subnetting und Lernspiele (Hex/Dez/Bin, Subnetting, Masken, IPv6), Rekorde nur lokal
- `elab.js`: E-Technik-Lab (hängt sich an lab.js): Infoseite E-Technik & Sperrfach mit Rechnern, Lernspiele Ohm-Blitz, Schaltungs-Knacker, Leitungs-Check, Abschalt-Check, Sperrfach-Blitz sowie OSI & Ports-Blitz
- `tracking.js`: Konten (Supabase), Ausbilder-Bereich, „Versteh ich nicht“, Weiterlernen ohne Server mit späterem Nachspeichern
- `social.js`: Likes, Kommentare, Teilen
- `pwa.js`, `sw.js`, `manifest.webmanifest`, `icons/`: Installation als App
- `config.js`: Supabase-URL und öffentlicher (publishable) Key
- `supabase/setup.sql`: Datenbank und Zugriffsregeln, `supabase/ANLEITUNG.md`: Einrichtung
- `videos/`: Lernvideos und Vorschaubilder

Datensparsam: Der Ausbilder sieht nur, wie viele Azubis die App pro Tag nutzen, und freiwillige Meldungen „Versteh ich nicht“.
