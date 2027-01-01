# Lore: the brief

Build a complete web app called Lore, from empty to working.

## The app

Lore is a private diary you write as if it will end up in your memoir, plus letters to your future self that stay sealed until a chosen date. Tagline: "Every day is part of the story."

Function only for now. Keep the screens plain, clean and usable on a phone. Keep display code separate from data code, because the look will be redesigned later.

## Wording

- In the interface, a diary entry is "today's lore" (or "yesterday's lore", and so on), a sealed letter is "locked lore", and opening one is "lore unlocked". Keep buttons and error messages plain and clear.
- In code and the database, call them entries and letters.
- Keep the app name and tagline in one config file and use them from there everywhere.

## Rules that always apply

- Never make writing feel like a chore: no streaks, no missed-day counts, no guilt in any wording.
- Nothing a person types is ever lost.
- Sealed letters are sealed by the database, not just hidden on screen.
- Entry and letter text never goes into logs, error reports, emails or push notifications.
- Nothing on the server may depend on reading that text, so end-to-end encryption can be added later. The app must say plainly that v1 isn't end-to-end encrypted.

## Stack

Next.js App Router, TypeScript, and Supabase (Postgres, Auth, private Storage, scheduled jobs). Installable web app with web push. Check the current docs before setting each one up. Develop on local Supabase if Docker is available, with its local email inbox for testing. Keys go in .env.local, which stays out of git. Keep a .env.example. The service key must never reach browser code.

## Step 1: accounts and entries

- Sign up, log in, log out, reset password. Save the person's time zone and let them change it.
- Create, edit and delete entries. Several per day are allowed.
- Store the day an entry is about (a plain date) separately from when it was written. Default to today, or to yesterday between midnight and 4 am. Any past day can be picked, but no future days.
- Autosave with a small "Saved" state, plus a copy on the device that survives going offline or closing the tab. Make entry ids on the device so retries can't create duplicates.

Check: two test accounts can't read or change each other's data, even by calling the API directly. Typing, going offline and reloading loses nothing.

## Step 2: looking back

- A list of entries, newest day first, loaded in pages.
- "This day in past years", shown only when there is something to show.

Check: 500 generated entries scroll smoothly.

## Step 3: letters

- Write a draft, pick an open date, then lock it. Choices: a week, a month, next birthday, 31 December, one year, five years, a custom date, or "surprise me" (the server picks 1 to 24 months away and doesn't reveal it). Ask for a birthday only if that option is picked.
- Letters open at 8 am in the person's time zone.
- Once locked, the text can't be read or edited and the date can't be changed. The letter can be deleted after a confirmation.
- On opening: read it, write a reply, start the next one. An optional "every year" setting offers a new draft dated one year later, but never creates or locks one automatically. 29 February becomes 28 February in other years.
- Keep the text and the real open date in their own table, readable only while the letter is a draft or after the open date, using the database clock. Lock letters through a database function that checks the owner.

Check: with a development-only 2-minute option, calling the API directly as the owner returns no text early, and no date for a surprise letter. A locked letter can't be changed.

## Step 4: notifications

- When a letter opens, send an email, plus a push notification if enabled, saying only that a letter is ready.
- Writing reminders are off by default, with a choice of daily, weekly or monthly and a time.
- Explain that iPhone and iPad need the app added to the Home Screen for push.
- Keep a delivery record per letter and channel. Retry failures up to 5 times.

Check: running the job twice sends only one email and one push.

## Step 5: photos

- Up to 4 per entry. A photo alone counts as an entry. Resize on the device, remove location data, store in a private bucket and serve through short-lived links.

Check: another account can't open a photo, and an uploaded photo has no location data.

## Step 6: export and delete

- Export a zip: entries as Markdown, photos as files, everything as JSON. List sealed letters without their text, and say so on the export screen.
- Delete account removes every row and file, after a confirmation.

Check: the export matches the data, and nothing is left after deletion.

## How to work

- Turn on row level security for every table, with no access by default.
- Write automated tests for each step's checks. Run them, fix what fails, and commit before moving on. Never weaken or skip a test to make it pass.
- Make small commits with clear messages. Before each push, confirm that no keys, .env files or real diary entries are included.
- Note small decisions in DECISIONS.md.
- Keep LEARN.md up to date: a folder map at the top, and a section in simple English after each step.
- Don't build themes, pets, community features, voice notes, search, AI features or a native app.
