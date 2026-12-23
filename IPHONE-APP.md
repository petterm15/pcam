# PCAM for iPhone — plan

**Goal:** you type *"check my camera roll from Mon 3rd to Mon 10th and make a BTS video"* and PCAM searches the whole library itself. You don't pick any clips. It understands what's in each shot, edits the video and saves it back to Photos.

A website can't do this because Safari only hands over the files you pick. An installed app can ask once for permission to read Photos, and then search it by date, album and content.

## Status

- [x] **Step 1: app shell.** The `ios/` Xcode project (Capacitor 7, Swift Package Manager) has the app icon, a black launch screen and the Photos, camera and microphone permission texts. A native `PcamPhotos` add-on (`ios/App/App/PcamPhotos.swift`) asks for Photos access and counts videos, photos and screenshots by date. ✦ Make a video shows that count inside the app. Every push builds the app on GitHub's Macs (`.github/workflows/ios.yml`).
- [x] **Step 2: straight from Photos.** In the app, ✦ Make a video (or typing *"check my camera roll from the 3rd to the 10th and make a bts video"*) searches the whole library by date and/or album. There's no picker. It judges up to 240 clips from tiny frames (sharpness, light, motion, duplicates), skips screenshots and screen recordings, and copies in only the winning clips, downloading them from iCloud if needed. Native: `list`, `albums`, `frames`, `file` in `PcamPhotos.swift`.
- [x] **Step 3: what's in each shot.** Apple's on-device Vision labels a frame of each clip (people, camera, stage, food, document…), counts faces, and on iOS 18+ gives an aesthetics score with a "utility shot" flag. Each video style has things it likes (BTS: crew, cameras, lights, stages, mics; travel: landmarks, beaches, cities; gym: weights…). Off-topic shots such as documents, receipts and utility photos are skipped. The result says what the chosen shots show.
- [x] **TestFlight pipeline.** `.github/workflows/testflight.yml` builds, signs and uploads in one press. Your one-time Apple setup is in [TESTFLIGHT-SETUP.md](TESTFLIGHT-SETUP.md).
- [ ] Steps 4, 5, 8

**Working on it:** `npm install`, then `npm run ios:sync` (copies the web app into `ios/`). On a Mac, `npm run ios:open` opens Xcode.

## Approach: wrap the editor PCAM already has, don't rewrite it

- **[Capacitor](https://capacitorjs.com)** puts the PCAM web app inside a real iPhone app. The timeline, effects, export and Make a video all keep working as they are.
- A small **native add-on in Swift** gives the editor what websites can't have:

| Feature | Apple framework | What it gives PCAM |
|---|---|---|
| Search the camera roll by date | PhotoKit (`PHAsset` fetch by `creationDate`) | Every clip from 3rd–10th, in about a second, with no picking |
| Albums by name | PhotoKit (`PHAssetCollection`) | "make a trip video from my Japan album" works exactly |
| Leave out junk | PhotoKit media subtypes + Screenshots / Screen Recordings albums | Screenshots, screen recordings and other non-camera items are known for sure, not guessed |
| Understand what's in each shot | Vision (`VNClassifyImageRequest`, faces; aesthetics score on iOS 18+) | Labels like *people, camera, stage, food, beach, document*. For a BTS video it favours crew, cameras, lights and sets, and skips receipts and memes |
| Fast previews | `PHImageManager` thumbnails | Checks hundreds of clips from small frames; only the chosen clips are loaded in full |
| iCloud clips | `PHAssetResourceManager` (network allowed) | Downloads only the clips it picked, with progress |
| Save the result | `PHPhotoLibrary` | The finished video goes straight into Photos |

Everything runs **on the phone**. Clips are never uploaded for analysis, and Apple's Vision models are free.

**One thing to watch:** Google doesn't allow its sign-in page inside apps that show a website this way. Drive sync needs Google's native sign-in (the GoogleSignIn SDK). The Drive code itself stays the same.

## Steps

1. **App shell (1 session).** Capacitor project in `ios/`, app icon and name, and the text iPhone shows when it asks for Photos access. The editor runs in the app.
2. **Photos add-on (1–2 sessions).** Native functions:
   - `listByDate(from, to)` and `listAlbum(name)`, returning ids, dates, length, kind (camera / screenshot / screen recording / live photo / slo-mo) and location.
   - `thumb(id)` and `file(id)`.
   - Make a video calls these when it runs inside the app and keeps the current picker on the website.
3. **Content check (1 session).** Vision labels and faces on 2–3 frames per clip, plus a score for each video type. For example, BTS likes *camera, tripod, lighting, people, stage*; gym likes *gym, weights*; travel likes *landmark, beach, street*. This score is added to the sharpness, light and motion score PCAM uses today.
4. **Save and share (½ session).** Export goes to Photos; the share sheet covers TikTok and Instagram.
5. **Google sign-in (½ session).** Native sign-in, then the same Drive sync.
6. **Build in the cloud (1 session).** GitHub Actions on a Mac runner builds the app and sends it to **TestFlight**, so you don't need your own Mac. This is free for a public repo.
7. **Test with friends.** TestFlight takes up to 100 testers without App Store review.
8. **App Store (optional).** Privacy labels, screenshots, then review.

## What you need

- **Apple Developer Program:** $99/year, in your name. It's needed for TestFlight and the App Store.
- **An App Store Connect API key**, added as a secret on the GitHub repo, so the cloud build can sign the app and upload it. You don't paste it to Claude.
- **No Mac needed** if you use the cloud build. A Mac with Xcode makes fixing problems faster, but it's optional.
- **Your iPhone** with TestFlight, for testing. I can't run iOS here, so every build gets its first real test on your phone.

## What stays the same

- The website keeps working on any phone or computer. The app is an extra, not a replacement.
- It's the same code. Fixes and new features go to both, and only the Photos add-on is iPhone-only.
- Projects still sync through Google Drive between the app, the website and your laptop.
