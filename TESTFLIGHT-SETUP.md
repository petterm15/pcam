# Getting PCAM onto your iPhone with TestFlight

This is a one-time setup of about 30 minutes, plus Apple's approval wait in step 1. After it, each new version is one button press on GitHub, and it arrives in the TestFlight app on your phone. No Mac needed.

## 1. Join the Apple Developer Program ($99/year)

1. On your iPhone, install the **Apple Developer** app → **Account** → **Enroll now**. You can also do this at https://developer.apple.com/programs/enroll.
2. Enroll as an **Individual** with your Apple ID.
3. Wait for Apple's approval email. This is often within 48 hours.

## 2. Find your Team ID

Go to https://developer.apple.com/account → **Membership details** → **Team ID**. It's 10 letters and numbers, for example `AB12CD34EF`. Save it for step 5.

## 3. Create the app in App Store Connect

1. Go to https://appstoreconnect.apple.com → **Apps** → **+** → **New App**.
2. Fill in:
   - **Platforms:** iOS
   - **Name:** `PCAM - Video Editor`. It must be unique on the App Store; if it's taken, add something like your name. The name under the icon on your phone stays **PCAM**.
   - **Primary language:** English
   - **Bundle ID:** choose **io.github.petterm15.pcam**. If it isn't in the list yet:
     1. Open https://developer.apple.com/account/resources/identifiers/add/bundleId.
     2. Choose **App IDs** → **App**.
     3. Description: `PCAM`. Explicit Bundle ID: `io.github.petterm15.pcam`.
     4. Tap Continue, then Register, and come back to this form.
   - **SKU:** `pcam`
   - **User access:** Full access
3. Tap **Create**.

## 4. Make an App Store Connect API key

This key lets GitHub sign and upload the app for you.

1. Go to https://appstoreconnect.apple.com/access/integrations/api → **Team Keys**. The first time, tap **Request Access** and accept.
2. Tap **+** (Generate API Key). Name: `GitHub PCAM`. Access: **Admin**. Admin is needed so it can create the signing certificate for you.
3. Note the **Issuer ID** (above the list) and the key's **Key ID**.
4. **Download** the key, a file called `AuthKey_XXXXXXXXXX.p8`. Apple lets you download it **only once**, so keep it safe and never share it.

## 5. Add four secrets to GitHub

Go to https://github.com/petterm15/pcam/settings/secrets/actions → **New repository secret**, and add each of these:

| Name | Value |
|---|---|
| `APPLE_TEAM_ID` | your Team ID from step 2 |
| `ASC_KEY_ID` | the Key ID from step 4 |
| `ASC_ISSUER_ID` | the Issuer ID from step 4 |
| `ASC_KEY_P8` | open the `.p8` file in a text editor and paste **all** of it, including the `-----BEGIN PRIVATE KEY-----` and `-----END PRIVATE KEY-----` lines |

GitHub keeps secrets encrypted, and no one can read them back, Claude included. Don't paste the key into a chat.

## 6. Send a build

1. Go to https://github.com/petterm15/pcam/actions/workflows/testflight.yml → **Run workflow** → **Run workflow**.
2. It takes about 15–25 minutes. A green tick means it was uploaded.
3. Apple then processes it for 5–30 minutes and emails you when it's ready.

## 7. Install it on your iPhone

1. In App Store Connect → your app → **TestFlight**. If there's a yellow warning about *Missing Compliance*, open the build and answer **None of the algorithms mentioned above**. The app already declares it uses no special encryption, so usually nothing is asked.
2. **Internal Testing** → **+** → create a group, for example `Me`, and add yourself. Your Apple ID is already a team member.
3. On your iPhone, install **TestFlight** from the App Store and open the invite email. **PCAM** appears; tap **Install**.

## Friends (up to 100 without review)

- **Internal testers** (instant): add them in App Store Connect → **Users and Access** (role *Developer* or *Marketing*), then to your TestFlight group. They need an Apple ID.
- **External testers** (up to 10,000, by email or a public link): the first build goes through a short Beta App Review, usually about a day.

## If the build fails

Open the failed run on GitHub and look at the red step:

- **"Missing repository secrets"**: one of the four secrets in step 5 isn't set, or has a typo in its name.
- **"No profiles…" or "not registered"**: check the bundle ID in step 3 is exactly `io.github.petterm15.pcam`, and that the key in step 4 has **Admin** access.
- **"No suitable application records"**: the app wasn't created in step 3.
- **Anything else:** send Claude the failed run's link.
