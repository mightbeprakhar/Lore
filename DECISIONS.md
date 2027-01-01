# Decisions

Small choices made while building, and the reason for each.

## Setup

- **The browser talks to Supabase directly.** The database rules decide who can see what, so the Next.js server never handles diary text. That keeps text out of server logs and leaves room for end-to-end encryption.
- **Logins are kept by the browser, not in server cookies.** Every page is the same file for everyone and holds no private data, so it can be stored on the device and opened offline.
- **Database access is closed by default.** New tables and functions can't be reached until a migration grants access.

## Entries

- **The copy on the device uses localStorage.** It saves before the next line of code runs, so closing the tab right after typing loses nothing. The last 20 saved texts are kept too, so a recent entry still opens offline. They are cleared on log out.
- **Every save carries a revision id made on the device.** The server uses it to recognise a repeated save and to notice when another device changed the same entry.
- **If two devices change the same entry, both versions are kept.** The second becomes its own entry with a short note. Nothing is merged or overwritten.
- **An entry deleted on one device comes back if another device still has unsaved changes to it.** Keeping text matters more than keeping a deletion.
- **Only one tab can edit an entry at a time.** A second tab waits and opens by itself when the first one closes.
- **Writing that hasn't been sent stays on the device after logging out**, and is sent at the next log in. The app says so before logging out.
- **Blank pages are never saved.**
- **The server checks for future days using the time zone in the person's settings.** The app uses the same one.
- **An entry can be up to 1 MB of text**, about 150,000 words. The limit measures size only.
- **Rules about text are triggers and not check constraints.** When a constraint fails, Postgres can log the whole row, diary text included.

## Looking back

- **Pages continue from the last entry shown, not from a page number.** Adding or deleting an entry while scrolling can't make the list skip or repeat one.
- **In years without 29 February, entries from that day show up on the 28th.**
- **"This day" follows the same midnight to 4 am rule as writing.** At 1 am it still shows yesterday's date.

## Letters

- **The seal is a database rule.** `letter_contents` can be read only while the letter is a draft or once its open time has passed on the database's clock. The app never asks for sealed text, and would get nothing if it did.
- **Nobody can write to the letter tables directly.** Saving, locking and replying go through database functions that check the owner.
- **Locking also removes the draft from the device**, and from other devices the next time the app opens there.
- **Locking checks that the saved text is the text on screen**, because nobody can check afterwards.
- **A locked letter keeps its exact opening moment.** Changing the time zone in settings affects only letters locked later. Otherwise changing it could open a letter early.
- **If a letter is locked on one device while another still has unsent changes, those changes become a new draft.**
- **Two versions of a reply are joined into one**, because a letter has one reply.
- **Only the month and day of a birthday are stored.** The year isn't needed. It is remembered for next time.
- **"31 December" picked on 31 December means next year**, and the same goes for a birthday.
- **A custom date can be up to 100 years away.**
- **A yearly letter that started on 29 February goes back to the 29th in leap years.** If a letter is opened late, the offer skips to the next date still ahead. Travelling west can't bring the offer closer than a year.
- **The 2-minute option needs a switch in the database** that only `supabase/seed.sql` turns on. That file runs on the local database. Never push it to the online one.

## Notifications

- **The database starts the sending.** A job in Postgres looks every minute for something due, and only then calls the app at `/api/jobs/notifications`. Nothing outside Supabase has to be scheduled.
- **The job's secret is never sent.** It signs the current time instead, because Supabase keeps outgoing requests in a table for a while. The app accepts a signature for 5 minutes.
- **Two runs can't send the same thing.** Each delivery is handed to one run only. The one remaining case is a crash after sending but before writing that down. Then it is sent again with the same message id, so phones replace the first notification and many inboxes hide the repeat.
- **"Retry up to 5 times" means one try plus five retries**, after 1 minute, 5 minutes, 15 minutes, 1 hour and 3 hours.
- **With several devices, a push counts as sent once one device has it.** Retrying would repeat it there.
- **Reminders go by push if it is on, and by email if it isn't.** A reminder more than 3 hours late is dropped.
- **Logging out turns off push on that device**, so the next person doesn't see it.
- **The server only contacts the push services of Google, Mozilla, Apple and Microsoft.** Push addresses come from browsers, so anyone could save a made-up one.

## Photos

- **Photos are redrawn on the device and saved as new JPEGs**, at most 2048 pixels on the longest side. Only the picture is copied, so location, camera and date details are left behind. The original stays on the person's device.
- **A photo's row is saved before its file.** The storage rules only accept a file that has a row, so there can't be files nobody knows about.
- **Photos waiting to upload are kept in IndexedDB**, because pictures don't fit in localStorage. They survive a reload and upload by themselves later.
- **Links to photos last 5 minutes.** The app makes new ones each time an entry is opened.
- **The scheduled job deletes files whose entry or photo was deleted**, in case the app lost its connection halfway.
- **The entry list shows how many photos there are, not the photos.** That keeps scrolling light until the redesign.
- **Some photo formats only open on some devices.** iPhone HEIC photos work in Safari. Where a browser can't open one, the app says so and suggests JPEG or PNG.

## Accounts

- **New accounts confirm their email first**, both locally and online.
- **Passwords need at least 8 characters.**

## Export and delete

- **The export is put together on the person's device**, not on the server. The server never holds a whole diary at once, and this keeps working if the text is encrypted later.
- **Before exporting, the app sends anything still waiting on the device.** If something couldn't be sent, or a photo hasn't arrived from another device, the screen says the file is incomplete.
- **Sealed letters are in the export without their text, and surprise letters without their date**, because the database doesn't give them out.
- **Deleting an account needs the word "delete" typed in.** A single button is too easy to press by accident.
- **Files go first, then the account.** If it stops halfway the person still has an account and can press the button again. Files are checked a second time after the account is gone, in case another device was still uploading.
- **The sign-in history of Supabase Auth is cleaned too**, because it keeps the email address after the account is gone.
- **Backups and emails already sent are out of reach.** An online Supabase project may keep backups for some days, and those still contain deleted accounts until they expire.

## Tools

- **Next.js is told not to write instruction files for AI tools.** Otherwise `npm run dev` adds an `AGENTS.md` to the project.
