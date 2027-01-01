# Learn how Lore works

## Map of the folders

```
app/                  The screens. Each folder is a web address.
  (account)/          Sign up, log in, reset password
  (diary)/            Screens for someone who is logged in
components/           Pieces of screen used by the pages
hooks/                Connect the data code to the screens
lib/                  The data code. Nothing here draws anything.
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
