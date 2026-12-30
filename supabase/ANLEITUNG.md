# E-TekTok: Konten einrichten (einmalig, ca. 15 Minuten)

## 1. Supabase (Datenbank + Login)
1. Auf https://supabase.com kostenlos registrieren, "New project" anlegen. **Region: Central EU (Frankfurt)**.
2. Authentication > Sign In / Providers > Email: **"Confirm email" ausschalten** (Azubis melden sich mit Benutzernamen an, es werden keine Mails verschickt).
3. SQL Editor > New query > Inhalt von `setup.sql` einfügen > Run.
4. Einladungscode festlegen (im SQL Editor):
   `update app_config set value = 'DEIN-CODE' where key = 'invite_code';`
5. Project Settings > API: **Project URL** und **anon / publishable key** kopieren und an Claude geben (der Key ist öffentlich gedacht). Den **service_role / secret key nie** weitergeben.
6. Datenschutz: Organization Settings > Legal Documents > **DPA (Auftragsverarbeitungsvertrag)** abschließen.

## 2. Ausbilder-Konto
1. App öffnen, "Neu hier? Konto anlegen", eigenen Benutzernamen + Code eingeben.
2. Im SQL Editor: `update profiles set role = 'ausbilder' where username = 'DEIN-BENUTZERNAME';`
3. App neu laden: oben links erscheint 📊 für den Ausbilder-Bereich (Nutzung gesamt, „Versteh ich nicht“-Meldungen, Passwörter, Kommentare).

## 3. Azubis
- Link zur App + Einladungscode weitergeben. Jeder legt sich selbst ein Konto an (Benutzername, Vorname, Passwort).
- Passwort vergessen: im Dashboard beim Azubi "Passwort zurücksetzen".
- Azubi löschen (z. B. Ausbildungsende): Supabase > Authentication > Users > löschen. Statistik wird mitgelöscht.
- Code ändern, wenn alle drin sind (Schritt 1.4), damit sich niemand Fremdes registriert.

## 4. Hosting (GitHub Pages)
Alle Dateien aus `etektok/` (ohne `video-tool/` und `vorschau/`) in ein GitHub-Repository, Settings > Pages > Branch `main` / root. Kostenlose GitHub-Konten brauchen dafür ein **öffentliches** Repository; es enthält nur App-Code, keine Azubi-Daten.
Erst auf GitHub Pages (https) funktioniert der Button „Als App installieren“ (Android/PC ein Klick, iPhone mit kurzer Anleitung). Installieren braucht keine Admin-Rechte; am Arbeits-PC einfach im Browser lassen.

## Was wird gespeichert? (für Betriebsrat/Datenschutz)
- Konto: Benutzername, Vorname, Rolle. Keine E-Mail.
- Lernfortschritt (XP, beantwortete Fragen): nur für den Azubi selbst lesbar, auch der Ausbilder sieht ihn nicht.
- Nutzung: nur die Anzahl aktiver Azubis pro Tag, ohne Namen.
- „Versteh ich nicht“: freiwillig, auf Wunsch anonym.
- Likes, Kommentare, Teilen: für alle angemeldeten Azubis sichtbar (Teilen nur für Absender und Empfänger).
- Keine Lernzeiten, keine Quiz-Ergebnisse, keine Klickverläufe beim Ausbilder.

## Wenn die Datenbank pausiert ist (Gratis-Tarif, etwa 7 Tage kaum Nutzung)
- Wer sich auf dem Gerät schon angemeldet hat, lernt normal weiter. Oben links steht „Offline“. Fortschritt, Gecheckt-Klicks und „Versteh ich nicht“ bleiben auf dem Gerät und werden automatisch nachgeschickt.
- Nicht möglich während der Pause: neue Konten, Anmelden auf einem neuen Gerät oder nach dem Abmelden, Kommentare, Teilen, Ausbilder-Bereich.
- Wieder einschalten: Supabase > Projekt öffnen > „Resume project“.
