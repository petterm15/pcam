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

## Optional: “Continue with Google” and “Continue with Facebook”

PCAM shows these buttons in the sign-in box as soon as you switch them on in Supabase; until then people sign in with email and password. Both are free. In each step below, **your callback URL** is your Project URL with `/auth/v1/callback` on the end, e.g. `https://abcdxyz.supabase.co/auth/v1/callback` (Supabase also shows it, with a copy button, on the provider's page).

First, in Supabase → **Authentication → URL Configuration**, check **Site URL** is `https://petterm15.github.io/pcam/` and add the same address under **Redirect URLs**.

### Google (about 10 minutes)
1. Go to **console.cloud.google.com** → sign in → top bar **Select a project → New project** → name it `PCAM` → **Create**, then make sure it's selected.
2. Menu → **APIs & Services → OAuth consent screen** (may be called **Google Auth Platform → Branding**) → **Get started**:
   - App name `PCAM`, your email as support email → Audience **External** → your email as contact → agree → **Create**.
   - **Branding**: add the privacy policy link `https://petterm15.github.io/pcam/privacy.html` and app home page `https://petterm15.github.io/pcam/`.
   - **Audience**: press **Publish app** (basic profile and email need no Google review), or leave it in Testing and add your friends' Gmail addresses under **Test users**.
3. **Clients** (or **Credentials → Create credentials → OAuth client ID**) → type **Web application** → name `PCAM`:
   - **Authorised JavaScript origins**: `https://petterm15.github.io`
   - **Authorised redirect URIs**: your callback URL
   - **Create**, then copy the **Client ID** and **Client secret**.
4. Supabase → **Authentication → Sign In / Providers → Google** → turn it on → paste the Client ID and Client secret → **Save**.

### Facebook (about 15 minutes)
1. Go to **developers.facebook.com** → **My Apps → Create app**. Use case **Authenticate and request data from users with Facebook Login** → app name `PCAM` → create.
2. **Use cases → Facebook Login → Customize**: under **Permissions**, add **email** (public_profile is already there).
3. **Facebook Login → Settings**: paste your callback URL into **Valid OAuth Redirect URIs** → **Save**.
4. **App settings → Basic**: privacy policy URL `https://petterm15.github.io/pcam/privacy.html`, the same link for **User data deletion** (it explains how), pick a category, add an app icon if asked → **Save**. Copy the **App ID** and **App secret** (press Show).
5. Supabase → **Authentication → Sign In / Providers → Facebook** → turn it on → paste App ID (as Client ID) and App secret → **Save**.
6. While the Facebook app is in **Development** mode only you (and people you add under **App roles → Roles** as testers) can use it — fine for a few friends. To let anyone in, switch it to **Live** at the top of the app page.

The 5-account limit still applies, whichever way people sign up. Supabase joins a Google or Facebook sign-in to an existing account that has the same, confirmed email address.

**Free for you and your friends:** the free plan needs no card and never charges you. It has 1 GB of clip storage shared by everyone, so PCAM is careful with it:
- clips under 15 MB upload as they are; longer ones upload as a small 540p copy (about 5–10 MB per minute) for editing on your other devices — the original stays on the device it came from and exports in full quality;
- only **5 accounts** can be made (`setup.sql` enforces this on the server — a 6th sign-up is refused), and each person gets 200 MB of cloud clips, shown as a bar under ☁, so 5 × 200 MB = the free 1 GB;
- ☁ → **Free up space** removes cloud clips of projects not opened for 2 weeks (the projects stay).

One thing to know: Supabase pauses a free project after a week with nobody using it. Open supabase.com → your project → **Restore** and it comes back with everything in it.
