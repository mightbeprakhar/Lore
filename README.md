# Lore

A private diary you write as if it will end up in your memoir, plus letters to your future self that stay sealed until a date you choose.

Version 1 is not end-to-end encrypted. Whoever runs the database can read what is in it.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer and [Docker Desktop](https://www.docker.com/products/docker-desktop/), with Docker running.

```bash
npm install
```

```bash
npx supabase start
```

```bash
npm run setup:local
```

```bash
npm run dev
```

Open http://localhost:3000. Emails sent by the app on your computer appear at http://127.0.0.1:54324, and the database can be viewed at http://127.0.0.1:54323.

To stop the database, run `npx supabase stop`. To wipe it and start again, run `npx supabase db reset`.

## Test it

The tests need local Supabase running. They make temporary accounts and remove them afterwards.

| Command | What it checks |
| --- | --- |
| `npm run check` | Code style and types |
| `npm test` | Logic, database rules and privacy |
| `npm run test:wait` | That a real 2-minute letter stays sealed until it opens (takes 2 minutes) |
| `npm run build` then `npm run test:browser` | The real app in a browser (run `npx playwright install chromium` once first) |
| `npm run check:secrets` | That no keys or private files are in git |

Run `npm test` and `npm run test:browser` one after the other, not at the same time. The first pauses the sending of notifications, which the second needs. Stop `npm run dev` before the browser tests, or they will test that instead of the build.

## Put it online

This hasn't been tried yet. It needs accounts at Supabase, a host that runs Next.js, and a service that sends email over SMTP.

1. Create a project at [supabase.com](https://supabase.com). Link this folder to it, then create the tables. Don't add `--include-seed`: the seed file is only for your computer.

   ```bash
   npx supabase login
   ```

   ```bash
   npx supabase link
   ```

   ```bash
   npx supabase db push
   ```

2. Put the app on the host, with every variable from `.env.example` filled in. Leave `NEXT_PUBLIC_TWO_MINUTE_LETTERS` empty, and make a new `JOB_SECRET`. `.env.example` says how to make each key.
3. In Supabase, under Authentication, URL Configuration, set the site URL to your address and add your address followed by `/**` to the redirect URLs.
4. In Supabase, under Authentication, set up the same SMTP service, so sign-up and password emails arrive. Keep email confirmation on, and set the shortest password to 8.
5. In the Supabase SQL editor, tell the database where the app is. Use your own address, and the same `JOB_SECRET` as in step 2.

   ```sql
   select vault.create_secret('https://your-address', 'lore_app_url');
   select vault.create_secret('your-job-secret', 'lore_job_secret');
   ```

6. Make an account on your address, lock a letter for the next day, and check that the email arrives when it opens.

## Other files

- `SPEC.md`: what the app should do
- `DECISIONS.md`: choices made along the way, and why
- `LEARN.md`: how the code works, in simple English
