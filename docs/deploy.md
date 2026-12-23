# Deploying JobMatch

This guide puts JobMatch online for the first time: the API on Render, the website on Vercel, and the data on Neon. Do the steps in this order. Each one names what you should see when it worked.

You need accounts on GitHub, Neon, Render and Vercel, all on their free plans. Run the commands from the `backend` folder in PowerShell.

## 1. Merge the work into `main`

Render and Vercel deploy from `main`. Merge the open pull requests on GitHub in this order:

1. M1 into `main`.
2. M2. Change its base to `main` first, if GitHub has not already done so.
3. M3. Change its base to `main` first, if GitHub has not already done so.

## 2. Prepare the Neon database

`backend/.env` points at the Neon `production` branch. Add a demo email and password to it. The password is shown on the website, so make one only for the demo:

```
DEMO_EMAIL=demo@your-domain.example
DEMO_PASSWORD=<a new password, 8 to 64 characters>
```

Then run:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m scripts.seed_skills
.\.venv\Scripts\python.exe -m scripts.seed_demo
```

You should see "0 added" from the skills step, because the list is already there, and then "Demo account ready: 1 resume, 9 jobs, 9 matches, 9 applications."

Run these from your PC before every deploy that changes the tables. Render's start command does not run them, because the free server restarts each time it wakes up.

## 3. Create the API on Render

1. In the Render dashboard, choose **New**, then **Blueprint**, and pick the `JobMatch` repository. Render reads `render.yaml`.
2. Fill in the values it asks for:
   - `DATABASE_URL`: the **pooled** `DATABASE_URL` from `.env.local` at the project root, with its start changed from `postgresql://` to `postgresql+psycopg://`.
   - `CORS_ORIGINS`: `http://localhost:3000` for now. Step 5 changes it.
   - `GEMINI_API_KEY` and `GEMINI_MODEL`: the same values as in `backend/.env`.
3. Deploy, and wait for the build to finish. The first build takes a few minutes.

Check: open `https://<your-service>.onrender.com/health`. It should show `{"status":"ok"}`.

## 4. Create the website on Vercel

1. In Vercel, choose **Add New**, then **Project**, and import the `JobMatch` repository.
2. Set **Root Directory** to `frontend`. Vercel detects Next.js.
3. Before the first build, add these environment variables. Vercel writes them into the pages when it builds, so a later change needs a new build:
   - `NEXT_PUBLIC_API_URL`: the Render URL from step 3, with no trailing slash.
   - `NEXT_PUBLIC_DEMO_EMAIL` and `NEXT_PUBLIC_DEMO_PASSWORD`: the demo values from step 2.
4. Deploy.

## 5. Let the website call the API

On Render, change `CORS_ORIGINS` to the Vercel production address, such as `https://<your-project>.vercel.app`, with no trailing slash. Render redeploys by itself.

Vercel preview builds get addresses of their own, which `CORS_ORIGINS` does not list, so they cannot call the API. Check the site on the production address.

Check, replacing both addresses:

```powershell
curl.exe -i -X OPTIONS https://<your-service>.onrender.com/auth/login -H "Origin: https://<your-project>.vercel.app" -H "Access-Control-Request-Method: POST"
```

The answer should include `access-control-allow-origin: https://<your-project>.vercel.app`.

## 6. Check the live site

On the Vercel address:

1. Register a new account, log in, upload a resume, and run a match.
2. Save the match as an application, drag its card on the Tracker, and open its detail page.
3. On New match, paste a whole job post into "Paste the job post or its link" and press **Fill in the details**. The fields should fill in within about 15 seconds. If it says it could not fill in the details, Gemini is busy or over its quota: check the model and the quota in Google AI Studio.
4. Log out, then press **Try the demo account** on the home page.

The first request after 15 quiet minutes can take up to a minute while the free Render server wakes up. The site shows "Waking the server…" while it waits.

When you are done, run `seed_demo` again from step 2, so the demo starts clean. Run it again whenever visitors have changed the demo account.

## 7. Try it on your phone

Open the Vercel address on your phone. Check that the pages fit the screen, that a long press drags a card, and that the **Move to** menu works.
