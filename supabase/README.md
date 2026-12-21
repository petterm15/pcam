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

**Free for you and your friends:** the free plan needs no card and never charges you. It has 1 GB of clip storage shared by everyone, so PCAM is careful with it:
- clips under 15 MB upload as they are; longer ones upload as a small 540p copy (about 5–10 MB per minute) for editing on your other devices — the original stays on the device it came from and exports in full quality;
- only **5 accounts** can be made (`setup.sql` enforces this on the server — a 6th sign-up is refused), and each person gets 200 MB of cloud clips, shown as a bar under ☁, so 5 × 200 MB = the free 1 GB;
- ☁ → **Free up space** removes cloud clips of projects not opened for 2 weeks (the projects stay).

One thing to know: Supabase pauses a free project after a week with nobody using it. Open supabase.com → your project → **Restore** and it comes back with everything in it.
