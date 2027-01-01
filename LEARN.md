# Learn how Lore works

## Map of the folders

```
app/                  The screens. Each folder is a web address.
  (account)/          Sign up, log in, reset password
  (diary)/            Screens for someone who is logged in
  api/                Addresses that run code on the server instead of showing a screen
components/           Pieces of screen used by the pages
hooks/                Connect the data code to the screens
lib/                  The data code. Nothing here draws anything.
  server/             Runs only on the server, where the secret keys are
config/app.ts         The app name and tagline
public/sw.js          Lets the app open offline
supabase/
  config.jsonc        Settings for the local database
  migrations/         The database, built up one file per step
  seed.sql            Development switches, for your computer only
scripts/              Small helper commands
tests/
  unit/               Logic on its own, very fast
  database/           The real local database, called like an attacker would
  browser/            The real app in a real browser
  wait/               Waits for a real letter to open
```

Brackets in a folder name, like `(diary)`, group screens together without changing the web address.

## Step 1: accounts and entries

**What was built.** You can sign up, log in, reset your password, and write, edit and delete entries. Everything you type is copied to your device first and sent to the database a moment later.

**Files that matter**

- `supabase/migrations/20270101000100_accounts_and_entries.sql` makes the tables and says who may touch each row.
- `lib/localDocs.ts` keeps the copy on the device.
- `lib/saveDoc.ts` sends one text to the database and deals with the answer.
- `lib/docSession.ts` runs one open editor: when to save, when to retry, what status to show.
- `components/EntryEditor.tsx` is the screen you type on.

**From a key press to the database and back**

1. You press a key. `EntryEditor.tsx` calls `session.edit({ body: ... })`.
2. `docSession.ts` writes the new text to localStorage straight away and shows "Saving…".
3. One second after you stop typing, `saveDoc.ts` calls the database function `save_entry`.
4. Postgres checks the row is yours, saves it, and answers `saved`.
5. `docSession.ts` marks the copy as sent, and the screen shows "Saved".

If step 3 fails because you are offline, the text is already safe from step 2, and the app tries again later.

**Three new terms**

- **Row level security (RLS).** Rules inside the database that decide which rows each person can see. Example: the policy "Read own entries" has `user_id = (select auth.uid())`, so even someone calling the API by hand only ever gets their own rows.
- **Idempotent.** Safe to do twice with the same result as doing it once. `save_entry` is idempotent because the entry's id is made on your device: if the same save arrives twice, it updates the same row instead of adding a second one.
- **Debounce.** Waiting for a pause before acting. `TYPING_PAUSE_MS = 1000` in `docSession.ts` means the app saves once you pause for a second, not on every letter.

**Try it yourself**

- Change: open `config/app.ts` and edit the tagline.
- Check: run `npm run dev`, log out, and look at http://localhost:3000. Your new tagline shows under the name.
- Undo: `git restore config/app.ts`

## Step 2: looking back

**What was built.** The "My lore" screen now lists your entries, newest day first, and fetches more as you scroll. If you wrote something on this day in an earlier year, it appears at the top.

**Files that matter**

- `supabase/migrations/20270101000200_looking_back.sql` has two database functions: `list_entries` and `list_past_years`.
- `lib/entries.ts` calls those functions.
- `hooks/useEntryPages.ts` remembers which entries are loaded and fetches the next page.
- `components/EntryList.tsx` draws the list and notices when you get near the end.
- `components/PastYears.tsx` draws the past years, or nothing at all.

**From a scroll to the database and back**

1. You scroll down. An invisible marker at the end of `EntryList.tsx` gets close to the screen.
2. The browser tells the page, and it calls `loadMore()` in `useEntryPages.ts`.
3. `listEntries` in `lib/entries.ts` sends the last entry you have to the database function `list_entries`.
4. Postgres finds the next 20 older entries that are yours and sends them back.
5. `useEntryPages.ts` adds them to its list, and React draws them.

**Three new terms**

- **Pagination.** Fetching a long list in pieces. `PAGE_SIZE = 20` means 500 entries arrive in small pages instead of all at once.
- **Index.** A sorted lookup the database keeps so it doesn't have to read every row, like the index of a book. `entries_newest_first` keeps each person's entries in the exact order the list needs.
- **Hook.** A function starting with `use` that gives a React component memory or behaviour. `useEntryPages` holds the loaded entries, so `EntryList.tsx` only has to draw them.

**Try it yourself**

- Change: in `components/EntryPreview.tsx`, change `PREVIEW_LENGTH = 280` to `80`.
- Check: run `npm run dev`, write an entry longer than a couple of lines, and open "My lore". The preview is cut off sooner. Open the entry to see that the full text is still there.
- Undo: `git restore components/EntryPreview.tsx`

## Step 3: letters

**What was built.** You can write a letter, choose when it opens, and lock it. Until then the database refuses to show it, even to you. When it opens you can read it, reply, and start the next one.

**Files that matter**

- `supabase/migrations/20270101000300_letters.sql` holds the seal, the date sums and the function that locks a letter.
- `lib/letters.ts` is everything the app can ask about letters.
- `components/LetterEditor.tsx` is where you write, and `components/LockForm.tsx` is where you pick the date.
- `components/UnlockedLetter.tsx` shows an opened letter, with `components/ReplyEditor.tsx` under it.
- `tests/database/letters.test.ts` tries to break the seal in many ways.

**From pressing "Lock it" to the database and back**

1. `LetterEditor.tsx` first saves any last words and waits for the answer.
2. It calls `lockLetter` in `lib/letters.ts`, which calls the database function `lock_letter`.
3. Postgres checks that you own the letter, works out 8 am on the right day in your time zone, and fills in `open_at`.
4. From that moment the rule on `letter_contents` hides the row, because `open_at` is in the future.
5. The app removes its own copy of the text and shows the letter under "Locked lore".

Nothing has to happen to open it. Once the clock passes `open_at`, the same rule starts letting you see the row.

**Three new terms**

- **Database function.** Code that runs inside the database. `lock_letter` does its checks and its changes there, so there is no way to do one without the other.
- **Security definer.** A function that runs with its maker's rights, not the caller's. You have no permission to write to `letters`, but `lock_letter` does, and it checks it is really you before changing anything.
- **Time stamp with time zone.** An exact moment that is the same everywhere on Earth. `open_at` is one. "8 am in Delhi" and "2:30 am in London" are the same `open_at`. Compare it with `entry_date`, which is only a day and has no clock.

**Try it yourself**

- Change: in `components/LockForm.tsx`, change the label `"In a week"` to `"A week from today"`.
- Check: run `npm run dev`, write a letter, and press "Choose when it opens". Then pick "In 2 minutes", lock it, and watch it open.
- Undo: `git restore components/LockForm.tsx`

## Step 4: notifications

**What was built.** When a letter opens, you get an email, and a notification if you turned that on. You can also choose writing reminders. Nothing that is sent ever includes your writing.

**Files that matter**

- `supabase/migrations/20270101000400_notifications.sql` keeps the delivery records and the every-minute schedule.
- `app/api/jobs/notifications/route.ts` is the address the database calls.
- `lib/server/notificationJob.ts` sends everything that is due.
- `lib/server/messages.ts` has every word that can ever be sent.
- `public/sw.js` shows the notification on your device.
- `components/PushSettings.tsx` and `components/ReminderForm.tsx` are the settings.

**From an opening letter to your phone and back**

1. Every minute, a job inside Postgres checks if anything is due. Usually nothing is, and it stops there.
2. When a letter has opened, it calls `/api/jobs/notifications` with a signature that proves who is calling.
3. `notificationJob.ts` asks for work with `claim_deliveries`. Postgres writes one record for the email and one for the push, and reserves them for this run.
4. The email goes to your email service. The push goes to Google, Apple, Mozilla or Microsoft, who pass it to your device.
5. `finish_delivery` writes down whether it worked. If it didn't, a later run tries again.

**Three new terms**

- **Cron job.** Something that runs on a timetable. `'* * * * *'` in `cron.schedule` means every minute.
- **Service worker.** A small script the browser keeps running for a site even when no tab is open. `public/sw.js` uses it to show notifications and to open the app offline.
- **Environment variable.** A setting given to a program from outside its code. `SUPABASE_SECRET_KEY` lives in `.env.local`, so it is never in git. Only names starting with `NEXT_PUBLIC_` reach the browser.

**Try it yourself**

- Change: in `lib/server/messages.ts`, change the subject `"A letter is ready"` to `"Lore unlocked"`.
- Check: run `npm run dev`, lock a letter with "In 2 minutes", and wait about 3 minutes. The email with your new subject appears at http://127.0.0.1:54324.
- Undo: `git restore lib/server/messages.ts`

## Step 5: photos

**What was built.** An entry can have up to 4 photos, with or without words. Photos are made smaller on your device, and hidden details like the location are left behind.

**Files that matter**

- `supabase/migrations/20270101000500_photos.sql` makes the private storage and its rules, and allows only 4 per entry.
- `lib/resizePhoto.ts` makes the small, clean copy.
- `lib/pendingPhotos.ts` keeps photos on the device until they are uploaded.
- `lib/photos.ts` uploads them and makes the short-lived links.
- `hooks/useEntryPhotos.ts` and `components/PhotoEditor.tsx` show them in the editor.

**From picking a photo to the database and back**

1. You pick a photo. `resizePhoto.ts` draws it on a blank canvas and saves that drawing as a new JPEG.
2. `pendingPhotos.ts` stores the copy on your device, and it appears in the editor.
3. Once the entry is saved, `lib/photos.ts` adds a row to the `photos` table. Postgres checks the entry is yours and has room.
4. The file goes to the private `photos` bucket, in a folder named after your account.
5. To show it, the app asks Supabase for links that work for 5 minutes and puts them in the page.

**Three new terms**

- **EXIF.** Hidden details a camera writes inside a photo, such as where and when it was taken. `tests/browser/photos.test.ts` uploads a photo with a location in Delhi and checks that it is gone.
- **Signed URL.** A link with a built-in proof and an end time. Anyone with the link can open the photo until `LINK_LASTS_SECONDS` has passed. After that it is useless.
- **Foreign key with cascade.** A link between two tables that cleans up after itself. `references public.entries (id) on delete cascade` means deleting an entry also deletes its photo rows.

**Try it yourself**

- Change: in `lib/resizePhoto.ts`, change `LONGEST_SIDE = 2048` to `400`.
- Check: run `npm run dev`, add a big photo to an entry, and press Done. Open the entry again: the photo is smaller on a wide screen and looks softer up close.
- Undo: `git restore lib/resizePhoto.ts`

## Step 6: export and delete

**What was built.** The "Your data" screen, reached from Settings. You can download everything as one zip file, or delete your account and everything in it.

**Files that matter**

- `app/(diary)/your-data/page.tsx` is the screen.
- `lib/exportData.ts` collects everything and builds the zip on your device.
- `lib/account.ts` asks the server to delete the account, then clears this device.
- `app/api/account/route.ts` is the address that does it. It checks who is asking.
- `lib/server/deleteAccount.ts` removes the files and the account.
- `supabase/migrations/20270101000600_delete_account.sql` cleans the two places that don't clean themselves.

**From pressing "Export everything" to the database and back**

1. `ExportData.tsx` first sends anything still waiting on your device.
2. `exportData.ts` asks Supabase for your rows, 500 at a time, until there are none left. Sealed letters come back without text, because the database won't give it.
3. It downloads each photo, writes each entry as a Markdown file, and adds `everything.json`.
4. The browser saves the zip. Our own server was never involved.

**From pressing "Delete everything" to the database and back**

1. `account.ts` calls `/api/account` with the proof that you are logged in.
2. The server asks Supabase who that proof belongs to, and deletes that person only.
3. Your photo files go first, then your account. Every table row that points to your account goes with it.
4. The answer comes back. The app clears your writing from this device and returns to the first page.

**Three new terms**

- **Markdown.** Plain text with simple signs for headings and pictures. `entryMarkdown` in `lib/exportData.ts` writes `# ` before the date to make it a heading. It opens in any text editor.
- **Bearer token.** A text that proves you are logged in to whoever receives it. `lib/account.ts` sends it in the `authorization` header. The server never trusts an id you send, only this token.
- **Pagination.** Fetching a long list in pieces. `fetchAll` in `lib/exportData.ts` asks for 500 rows after the last one it has. Without it, Supabase would stop at 1000 rows and the export would be missing entries without saying so.

**Try it yourself**

- Change: in `lib/exportData.ts`, find `*Written ${formatMoment(` in `entryMarkdown` and change `Written` to `Written down`.
- Check: run `npm run dev`, write an entry, and export from Settings, "Your data". Open the zip and look at the file in the `entries` folder.
- Undo: `git restore lib/exportData.ts`
