# Turning on “Continue with Google” (about 10 minutes, free, no card)

PCAM saves each person's projects and clips to **their own Google Drive**. There is no server: PCAM talks to Google Drive straight from the phone or computer. Google only needs to know which app is asking, so the app's owner creates one free **OAuth client ID** for PCAM, once.

## 1. Make a Google Cloud project
1. Go to **console.cloud.google.com** and sign in with your Google account (accept the terms if asked — no card is needed for any of this).
2. Top bar → **Select a project** → **New project** → name it `PCAM` → **Create**. Make sure `PCAM` is selected in the top bar afterwards.

## 2. Switch on Google Drive for it
3. Search bar at the top → type **Google Drive API** → open it → **Enable**.

## 3. The consent screen (what people see when they tap “Continue with Google”)
4. Menu (☰) → **APIs & Services → OAuth consent screen** (it may be called **Google Auth Platform**) → **Get started**:
   - App name: `PCAM`, user support email: your email → **Next**
   - Audience: **External** → **Next**
   - Contact email: your email → **Next** → agree → **Create**
5. **Branding** (left menu): fill in
   - App home page: `https://petterm15.github.io/pcam/`
   - App privacy policy link: `https://petterm15.github.io/pcam/privacy.html`
   - Authorised domains: `petterm15.github.io` → **Save**
6. **Data access** (left menu) → **Add or remove scopes** → find **`.../auth/drive.file`** (“See, edit, create and delete only the specific Google Drive files you use with this app”) → tick it → **Update** → **Save**.
7. **Audience** (left menu) → **Publish app** → **Confirm**.
   `drive.file` is a non-sensitive permission, so Google doesn't need to review PCAM. (If you'd rather keep it in *Testing*, add your friends' Gmail addresses under **Test users** instead — only they can sign in, and Google asks them to sign in again every 7 days.)

## 4. The client ID
8. **Clients** (left menu; or **Credentials → Create credentials → OAuth client ID**) → **Create client**:
   - Application type: **Web application**, name: `PCAM`
   - **Authorised JavaScript origins** → **Add URI**: `https://petterm15.github.io`
   - (no redirect URIs needed) → **Create**
9. Copy the **Client ID** — it looks like `1234567890-abc123def456.apps.googleusercontent.com`. (You don't need the client secret; PCAM never uses it.)

## 5. Put it in PCAM
10. Send the Client ID to Claude to build it in for everyone, **or** paste it yourself: PCAM → **☁ Sign in → Settings** → paste → **Save**.

That's it. Everyone taps **☁ Sign in → Continue with Google**, ticks “allow PCAM to see the files it makes in Google Drive” the first time, and their projects start syncing to a **PCAM** folder in their own Drive.

### Good to know
- **Free space:** every free Google account has 15 GB, shared with Gmail and Photos. ☁ shows how much PCAM uses and how much is left. Turn off **Full quality** under ☁ to send long clips as small 540p copies instead.
- **“☁ Tap to sync”:** browser apps get Google Drive access one hour at a time. When the button says *Tap to sync* (after an hour, or when you reopen PCAM), tap it once — Google may flash a small window — and syncing carries on. Edits are always kept on the device in between.
- **Privacy:** PCAM can only see files it created itself. Nothing else in anyone's Drive, Gmail or account.
- **No limits on people:** anyone with a Google account can use it; each person uses their own Drive.
