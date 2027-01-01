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

## Other files

- `SPEC.md`: what the app should do
- `DECISIONS.md`: choices made along the way, and why
- `LEARN.md`: how the code works, in simple English
