# Deploying IskolarFinder for free: step by step

Vercel (website + API) · Neon (database) · GitHub Actions (scans, database updates). About 30–40 minutes.
Button names can differ slightly as these sites change their layout; look for the closest match.

Your secrets are in `C:\Users\<you>\iskofinder-secrets.txt` (made by Claude, outside the project).
Open it in Notepad and keep it open: you copy values from it in every part. Never share or screenshot it.

---

## Part 0: Put the code on GitHub

The deployment reads the code from https://github.com/choivxcz/IskoFinder, so the latest version must be pushed.
In a terminal in `C:\Scholar Finder`:

```
git add -A
git commit -m "Deploy on Vercel + Neon + GitHub Actions"
git push origin main
```

Then open the repo page → **Actions** tab. If GitHub asks, click **"I understand my workflows, go ahead and enable them"**.
The **CI** workflow starts by itself. Wait for a green check (about 3–5 minutes). A red X means something failed:
click it, open the failed step, and send the error to Claude before going on.

---

## Part 1: Admin login (in the secrets file)

Fill in these two lines in `iskofinder-secrets.txt` and save:

- `ADMIN_EMAIL=` the email you'll sign in with as administrator.
- `ADMIN_PASSWORD=` a new strong password (16+ characters). Don't reuse any password you've used locally or elsewhere.

---

## Part 2: Neon (the database)

1. Go to **https://neon.com** → **Sign up** → **Continue with GitHub** → approve.
2. On **Create project**:
   - **Project name:** `IskoFinder`
   - **Postgres version:** the default (17 or newer)
   - **Region:** **AWS Asia Pacific 1 (Singapore)**: closest to the Philippines and to the API.
   - Click **Create project**.
3. On the project dashboard click **Connect** (top right).
4. In the window: **Branch** `main`, **Database** `neondb`, and turn **Connection pooling ON**.
5. Copy the connection string. It looks like
   `postgresql://neondb_owner:xxxx@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
   It must contain **`-pooler`**. Paste it after `DATABASE_URL=` in the secrets file and save.

---

## Part 3: GitHub secrets (so Actions can reach the database)

1. Repo page → **Settings** (top tab) → left menu **Secrets and variables** → **Actions**.
2. On the **Secrets** tab click **New repository secret** six times, one per line below.
   **Name** exactly as written, **Secret** = the value from your file (everything after `=`):

   | Name | Value from the file |
   |---|---|
   | `DATABASE_URL` | the Neon string |
   | `SECRET_KEY` | SECRET_KEY |
   | `FIELD_ENCRYPTION_KEY` | FIELD_ENCRYPTION_KEY |
   | `CRON_SECRET` | CRON_SECRET |
   | `ADMIN_EMAIL` | ADMIN_EMAIL |
   | `ADMIN_PASSWORD` | ADMIN_PASSWORD |

3. Create the database tables: **Actions** tab → left list **Migrate database** → **Run workflow** (right) →
   branch `main` → green **Run workflow**. Refresh after a few seconds; wait for the green check (about 1–2 minutes).
   Open the run → **migrate** → the last step should print `admin: <your email>` and `sources registered: 8`.

---

## Part 4: Vercel, the API project

1. Go to **https://vercel.com/signup** → plan **Hobby** → **Continue with GitHub** → approve.
2. Dashboard → **Add New…** → **Project**.
3. Under **Import Git Repository** find **IskoFinder** → **Import**.
   Not listed? Click **Adjust GitHub App Permissions**, give Vercel access to `IskoFinder`, come back.
4. Configure:
   - **Project Name:** `iskofinder-api` (if taken, anything; note the name).
   - **Root Directory:** click **Edit** → choose **`backend`** → **Continue**.
   - **Framework Preset:** **FastAPI** (if it's not detected, choose **Other**).
   - Open **Environment Variables** and add each (Key / Value → **Add**):

   | Key | Value |
   |---|---|
   | `ENV` | `production` |
   | `DATABASE_URL` | the Neon string |
   | `SECRET_KEY` | from the file |
   | `FIELD_ENCRYPTION_KEY` | from the file |
   | `CRON_SECRET` | from the file |
   | `PROXY_SECRET` | from the file |
   | `GEMINI_API_KEY` | your Gemini key (same as in `backend/.env`) |
   | `TAVILY_API_KEY` | your Tavily key (same as in `backend/.env`) |

5. Click **Deploy**. Wait for "Congratulations" (2–4 minutes).
6. Put the API next to the database: project → **Settings** → **Functions** → **Function Region** →
   **Singapore, Southeast (sin1)** → **Save**. Then **Deployments** → newest one → **⋯** → **Redeploy** → **Redeploy**.
7. Test: open `https://iskofinder-api.vercel.app/api/health` (use your real project address, shown on the project page).
   You should see something starting with `{"ok":true`. Write this address down: it's the **API address**.

---

## Part 5: Vercel, the website project

1. Vercel dashboard → **Add New…** → **Project** → **Import** IskoFinder again.
2. Configure:
   - **Project Name:** `iskofinder` (this becomes `https://iskofinder.vercel.app`).
   - **Root Directory:** **Edit** → **`web`** → **Continue**.
   - **Framework Preset:** **Next.js** (detected automatically).
   - **Environment Variables:**

   | Key | Value |
   |---|---|
   | `API_URL` | the API address from Part 4, e.g. `https://iskofinder-api.vercel.app` (no `/` at the end) |
   | `PROXY_SECRET` | from the file (same value as in the API project) |

3. **Deploy**. Wait for it to finish, then click the preview to open the site. This is the **website address**.
4. Check the website reaches the API: open `https://iskofinder.vercel.app/api/health`: the same `{"ok":true…` as before.

---

## Part 6: Turn on the scans

1. GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **Variables** tab → **New repository variable**:
   **Name** `API_URL`, **Value** the API address from Part 4.
2. **Actions** tab → **Scan sources** → **Run workflow** → **Run workflow**. Wait for the green check.
   From now on it runs by itself every 30 minutes, and Vercel runs maintenance once a day.

---

## Part 7: First use as admin

1. Open the website → **Sign in** with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
2. Go to **Admin → Sources & jobs**. All sources start **off** on purpose. Turn on the ones you want, for example
   **SM Foundation news**, **UniFAST** and the two **Web search** sources. Leave CHED, DOST-SEI and OWWA off: their sites
   block scanners (students still find them through the name search).
3. Click **Scan now** on one source to test it. Within a few minutes new records appear in **Admin → Review queue**.
   Verify the good ones so students see them as verified.
4. Sign out, **register a test student**, fill in the profile, and check Discover, the dashboard and the assistant.

---

## Part 8: Mobile app (optional, later)

Build the Expo app with `EXPO_PUBLIC_API_URL` set to the **website address** (not the API's).

---

## If something goes wrong

| What you see | What to do |
|---|---|
| CI or Migrate workflow is red | Open the run, click the red step, copy the error to Claude. |
| `/api/health` shows an error page | Vercel → API project → **Logs**: copy the red lines to Claude. |
| Website loads but sign-in says "Not signed in" / errors | Check `API_URL` (no trailing `/`) and that `PROXY_SECRET` is identical in both projects, then **Redeploy** the website. |
| Admin password doesn't work | Fix `ADMIN_PASSWORD` in GitHub secrets, then run **Migrate database** again (it resets the admin password). |
| Scans never run | Check the `API_URL` variable and `CRON_SECRET` secret in GitHub; the `CRON_SECRET` must equal the one in the API project. |

## Good to know

- Vercel's free plan is for non-commercial use.
- Town and name web searches run while the student waits (up to about a minute), because Vercel can't run background work.
- GitHub pauses scheduled workflows after 60 days with no repo activity; any push, or re-enabling it in **Actions**, resumes them.
- The free database has no backups. Now and then run `pg_dump "<DATABASE_URL>" > backup.sql` on your PC (needs Postgres tools).
- Every push to `main` redeploys both Vercel projects and updates the database automatically.
- Running everything on one server instead: `docker compose up` still works.
