# Setting up PCAM's cloud (about 5 minutes, free)

This gives PCAM accounts, projects that follow you between iPhone and computer, and clips stored in the cloud.

1. Go to **supabase.com** → sign up → **New project**. Pick any name and a database password (save it somewhere), and the region closest to you. Wait about a minute for it to start.
2. Open **SQL Editor** → **New query**, paste everything from `setup.sql`, and press **Run**. It should say "Success".
3. **Authentication → URL Configuration**: set **Site URL** to `https://petterm15.github.io/pcam/`.
4. (Optional, makes sign-up instant) **Authentication → Sign In / Providers → Email**: turn off **Confirm email**. If you leave it on, people tap a link in an email before their first sign-in.
5. **Project Settings → API** (or **Data API**): copy the **Project URL** and the **anon public** key.
   - Either send both to Claude so they're built into the app for everyone,
   - or paste them yourself in PCAM: ☁ Sign in → Cloud settings.

Both values are meant to be public. What people can see is controlled by the rules in `setup.sql`: everyone only ever sees their own projects and clips.

**Free plan limits:** 50 MB per file, 1 GB of clips in total, 50,000 monthly users. Clips over 50 MB get a 720p "cloud copy" for editing on your other devices; the device with the original still exports in full quality. The Pro plan ($25/month) raises this to 100 GB and lets you set a bigger per-file limit (Storage → Settings).
