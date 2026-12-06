# Hooking up the Upload quiz (free)

The Upload page (`upload.html`) reads your notes on your phone and sends only the
**text** to a tiny free "Worker" on Cloudflare. The Worker holds your secret
Google Gemini key and asks Gemini to write the questions.

The same Worker powers both study modes:

- **📖 Learn (in order)**: your file is split into sections of about 5–8 slides/pages. Each one
  gets a short smart summary with the 3 buttons (**um dumb it down pls..**, **More detail**,
  **Ask a question**), then 2–4 questions on just that part. A Final Review comes at the end.
- **⚡ Exam Cram**: one big quiz on the whole file.

> ✅ **Already done:** your Worker is made and its link
> (`https://xraysavvy-ai.opsab10.workers.dev`) is already in `upload.html`.
> It's still running the Cloudflare "Hello World" sample, so **you only need to do step B
> (steps 7–10: paste the code) and step C (the key)**.

You do this **once**. It takes about 10 minutes. Everything here is free.

> ⚠️ **Two rules**
> 1. **Never paste your Gemini key into a chat, a text, a GitHub file, or this repo.** It only goes in the Cloudflare "Secret" box (step C).
> 2. **No patient info.** On the free tier, Google may use what you send to improve its products. Only upload class notes and slides.

---

## A. Get a free Gemini API key (Google AI Studio)

1. On your phone or computer, go to **https://aistudio.google.com** and sign in with a Google account.
2. Agree to the terms if it asks.
3. Tap **Get API key** (left menu, or the menu ☰ on a phone).
4. Tap **Create API key**. If it asks for a project, pick the default one or let it create one.
5. Tap **Copy** next to the key (it starts with `AIza…`).
6. Keep this tab open. You'll paste the key in step C. **Don't send it to anyone.**

You do **not** need to add a credit card. The free tier is enough.

## B. Make a free Cloudflare Worker

1. Go to **https://dash.cloudflare.com/sign-up** and make a free account (email + password). Confirm your email.
2. In the left menu, tap **Workers & Pages** (it may be under **Compute**).
3. Tap **Create** (or **Create application**).
4. Choose **Start with Hello World!** (the Hello World template).
5. Give it a name, like `xraysavvy-quiz`. Tap **Deploy**.
6. Tap **Continue to project** (or **Edit code**).
7. Tap **Edit code**. You'll see a code editor with a little sample program.
8. Open this file on GitHub: `worker/worker.js` in the XRaySavvy repo. Tap **Raw**, then select all and copy.
9. Back in the Cloudflare editor, **delete everything** that's there and **paste** the worker.js code.
10. Tap **Deploy** (top right). Wait for it to say it's deployed.

> A computer is easier for step 9, but a phone works too.

## C. Add your Gemini key as a Secret

1. Go back to your Worker's page (tap the back arrow or the Worker's name).
2. Tap **Settings**.
3. Find **Variables and Secrets** and tap **Add**.
4. **Type:** choose **Secret**.
5. **Variable name:** type exactly `GEMINI_API_KEY` (all caps, with the underscores).
6. **Value:** paste your key from step A.
7. Tap **Deploy** (or **Save and deploy**).

Your key is now hidden inside Cloudflare. Nobody can see it, not even on GitHub.

## D. Check it's working

The Worker link (`https://xraysavvy-ai.opsab10.workers.dev`) is **already added** to
`upload.html`, so there's nothing to paste here. This link is **not** secret.

1. Open **https://xraysavvy-ai.opsab10.workers.dev** in your browser. You should see something like
   `{"ok":true,"service":"XRaySavvy quiz worker", ... "keySet":true,"actions":["questions","section","explain","ask","ocr"]}`.
2. Open the Upload page. The box at the top checks the Worker every time the page loads:

| What the Upload page says | What it means | Fix |
|---|---|---|
| ✅ **AI connected and ready** | Everything works | Nothing! |
| **Your Worker is set up, but the XRaySavvy code/key isn't added yet** | The Worker still has the Hello World sample (or can't be reached) | Do step B, steps 7–10 |
| **Almost there! … the Gemini key isn't added yet** | Code is in, key is missing | Do step C |
| **The Worker has an older version of the code** | Exam Cram works, Learn mode doesn't | Re-paste the newest `worker.js` (step B, 8–10) |

Tap **Check again** in that box after you deploy, so you don't have to reload. The demo Learn deck and the
demo quiz always work, even before the AI is ready.

---

## If something goes wrong

- **"Gemini's free tier is busy"**: you hit the per-minute limit. The page waits and keeps going on its own.
- **"Free daily limit is used up"**: wait until about 2 AM Central (midnight Pacific). Your questions so far are kept.
- **"Google rejected the API key"**: redo step C and paste the key again carefully.
- **"missing its GEMINI_API_KEY secret"**: step C wasn't saved or deployed. Do step C again.
- **Very few questions from a PDF**: it's probably a scanned PDF (pictures of text). Use the PowerPoint or a text PDF instead.

## Updating the Worker code later

Whenever `worker/worker.js` changes on GitHub (like when Learn mode was added), open it, tap **Raw**,
copy it all, and paste over the code in the Cloudflare editor, then tap **Deploy**. Your key stays saved.

## Changing the AI model (only if needed)

At the top of `worker.js` is `const MODEL = 'gemini-3.5-flash-lite';`. If Google ever
retires that model, change it to another free model from
https://ai.google.dev/gemini-api/docs/models, then tap **Deploy** again.

---

## Updating the Worker later (picture-question filter)

`worker/worker.js` has the quiz prompts plus a copy of the picture-question filter (the block between
`BEGIN QUESTION_FILTER_CORE` and `END QUESTION_FILTER_CORE`). The same filter lives in `question-filter.js` for the page.
If you change the filter, edit `question-filter.js`, run `node tools/sync-question-filter.js`, run
`node --test tests/question-filter.test.js`, then re-paste `worker/worker.js` into the Worker and **Deploy**.

---

## Physics Tutor actions (admin page, owner-only)

The Worker also has `tutor_describe` (AI picture description of one slide image) and `tutor_ask`
(answer a question from your uploaded physics slides, with slide citations). Before spending any Gemini
call, the Worker checks the caller's Supabase login with the `tutor_access()` database function:

- `tutor_describe` only works for an admin (your account, in `private.app_admins`).
- `tutor_ask` works for an admin, or for any signed-in user once the database flag
  `physics_tutor_all_registered` is turned on (it is **off**). The page has a matching
  `PHYSICS_TUTOR_ALL_REGISTERED = false` in `physics-tutor.js`. Both must be on for classmates.

Slide search runs with the caller's own login, so Row Level Security decides which slides the Worker sees.
No new secrets are needed; it uses the same `GEMINI_API_KEY`.

Deploying from a computer (optional): in the `worker` folder run `npx wrangler deploy`.
To undo a bad deploy: `npx wrangler rollback` (pick the previous version).
