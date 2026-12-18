# Deploying ClassPulse (free, with persistent data)

This guide takes ClassPulse live on **Render's free tier**, with the SQLite database kept safe by
**Litestream**, which continuously backs it up to **Backblaze B2** (free) and restores it when the
server restarts. Everything here is free and needs **no credit card**.

**Why not Vercel?** ClassPulse is a long-running server with a SQLite file on disk. Vercel is
serverless with no persistent disk, so the database wouldn't survive. Render runs the server as a
normal process, and Litestream solves the "disk resets on restart" problem.

You'll set up three free accounts: **GitHub** (code), **Backblaze B2** (database backups),
**Render** (hosting). Takes about 20–30 minutes the first time.

---

## Step A — Put the code on GitHub

Render deploys from a GitHub repo (it can be **private**).

1. Create a new **empty** repo at <https://github.com/new> (e.g. `classpulse`). Don't add a README.
2. In the project folder, connect and push:

```bash
git remote add origin https://github.com/<your-username>/classpulse.git
git push -u origin main
```

If git asks you to sign in, use your GitHub username + a **Personal Access Token** as the password
(<https://github.com/settings/tokens> → "Generate new token (classic)" → check `repo`).

> Your secrets are safe: `.env` and `client/.env` are git-ignored, so no keys get pushed. The live
> server gets its configuration from Render's environment variables instead.

---

## Step B — Create free storage on Backblaze B2 (for the database backups)

1. Sign up at <https://www.backblaze.com/sign-up/cloud-storage> (free, no card).
2. **Create a bucket:** B2 Cloud Storage → **Buckets** → **Create a Bucket**.
   - Name: something unique, e.g. `classpulse-db-<yourname>`.
   - Files in Bucket are: **Private**.
3. Note the bucket's **Endpoint** and **Region**. On the bucket list, the Endpoint looks like
   `s3.us-west-004.backblazeb2.com` — the `us-west-004` part is your **region**.
4. **Create an application key:** **Application Keys** → **Add a New Application Key**.
   - Allow access to: your bucket (or all).
   - Create it, then **copy the `keyID` and the `applicationKey` now** — the applicationKey is
     shown only once.

You now have five values for the next step:

| What | Example | Where it came from |
| --- | --- | --- |
| `LITESTREAM_BUCKET` | `classpulse-db-vamsi` | bucket name |
| `LITESTREAM_ENDPOINT` | `https://s3.us-west-004.backblazeb2.com` | bucket endpoint (add `https://`) |
| `LITESTREAM_REGION` | `us-west-004` | from the endpoint |
| `LITESTREAM_ACCESS_KEY_ID` | `0045f0…` | the key's `keyID` |
| `LITESTREAM_SECRET_ACCESS_KEY` | `K004x…` | the key's `applicationKey` |

---

## Step C — Deploy on Render

1. Sign up at <https://render.com> (you can "Sign in with GitHub" — easiest).
2. **New + → Blueprint**, and select your `classpulse` repo. Render reads `render.yaml` and proposes
   a free web service named **classpulse**.
3. It will ask for the five `LITESTREAM_*` values from Step B — paste them in. `JWT_SECRET` is
   generated automatically; `NODE_ENV` and `ALLOWED_EMAIL_DOMAINS` are preset.
4. Click **Apply / Create**. Render builds the Docker image (installs Node 24 + Litestream, builds
   the client, starts the server). The first build takes ~3–5 minutes.
5. When it's live, Render gives you a URL like **`https://classpulse.onrender.com`**. That's your
   link to share.

> **No Blueprint?** You can instead do **New + → Web Service → your repo → Runtime: Docker**, then add
> the same environment variables by hand (`NODE_ENV=production`, `ALLOWED_EMAIL_DOMAINS=iith.ac.in`,
> a long random `JWT_SECRET`, and the five `LITESTREAM_*`), and set Health Check Path to `/api/health`.

---

## Step D — First sign-in

The live database starts **empty** (your local data stays on your machine). On the live URL:

1. Open the link, go to the **Register** tab, and create an account with an **`@iith.ac.in`** email
   (registration is restricted to that domain). Do this for yourself and/or hand the link to your
   professor to register their own `@iith.ac.in` account.
2. Add a course, add some students, record a viva — then come back later and confirm the data is
   still there. That proves Litestream persistence is working.

---

## Good to know

- **First visit after idle is slow.** Render's free service "sleeps" after ~15 minutes of no
  traffic; the next request wakes it and takes ~30–60 seconds, then it's fast. This is normal for
  the free tier (not a bug). Tip: open the link a minute before showing your professor.
- **Data is safe across restarts.** Litestream copies every change to B2 within ~1 second and
  restores on boot, so sleeps, restarts and redeploys don't lose data.
- **Redeploys are automatic.** `autoDeploy` is on, so every `git push` to `main` redeploys.
- **Google sign-in** is wired up in `render.yaml` (`VITE_GOOGLE_CLIENT_ID` + `VITE_GOOGLE_HD` are
  baked into the client build, `GOOGLE_CLIENT_ID` verifies tokens on the server). The OAuth client ID
  is public, so it's committed. **One manual step is required:** in [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
  → your OAuth 2.0 Client → **Authorized JavaScript origins**, add your live origin
  (e.g. `https://classpulse-fbdf.onrender.com`, no trailing slash) and save. Without it Google blocks
  the button with *"The given origin is not allowed for the given client ID."* Email + password works
  regardless.
- **Upgrading to always-on** (no sleep) is Render's $7/mo instance type — a one-click change later if
  you want zero cold starts, no code changes required.

## Troubleshooting

- **Build fails downloading Litestream:** re-deploy (transient network), or bump `LITESTREAM_VERSION`
  in the `Dockerfile`.
- **App starts but data doesn't persist:** check the Render logs for `[entrypoint] Litestream
  configured` — if it says "not configured", a `LITESTREAM_*` var is missing/misspelled.
- **`403`/auth errors from B2 in logs:** the key or bucket name is wrong, or the endpoint is missing
  the `https://` prefix.
- **Everyone gets logged out after a redeploy:** `JWT_SECRET` isn't set (the Blueprint sets it
  automatically; if you deployed by hand, add a fixed `JWT_SECRET`).
