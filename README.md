# PCAM

A video editor that runs entirely in your browser, with a black-and-white interface. The raw clip and the edited draft sit side by side.

- **Command box:** type edits in plain English, e.g. `cut at 5 then black and white then add text "Wait for it"`. Type `help` for the full list. Commands it can't do yet are saved as notes for Claude.
- **Edit by text:** the transcript shows every word. Select words and delete them to cut that part of the video. One click removes filler words (um, uh…) and long pauses.
- **One-click first draft:** captions, filler and pause removal, punch-in zooms, music ducking and loudness fixed in one go.
- **Script panel:** write your script, put it on screen line by line, fix auto-captions to match it, or use the teleprompter while recording a voiceover.
- **Editing:** split, trim (Q/W), freeze frame, speed 0.1–8x, cut silences, ripple delete of a time range, copy and paste of clips and attributes, magnetic snapping.
- **Layers:** unlimited stacked tracks for overlays and picture-in-picture (video or image), logos, shapes, stickers, a progress bar, and blur, pixelate or black boxes (including automatic face blur). Each layer has green screen, background removal, masks, blend modes, borders, shadows and in/out animations.
- **Keyframes:** the ◆ next to any slider animates it over time, for clips, text and layers.
- **Timeline:** ripple editing, markers, multi-select (☑ Select: tap clips or Select all, then delete them together), group move, roll edit (Alt+drag), and hide, mute or lock per track. Speed ramps (montage, hero, bullet time…) and reverse.
- **Colour:** looks, exposure, contrast, saturation, temperature, tint, hue and fade. Colour wheels (shadows, midtones, highlights), RGB curves, built-in LUTs and .cube LUT import. Scopes: histogram, waveform, RGB parade, vectorscope.
- **Audio effects:** EQ, noise reduction, voice enhance, and voice changer (robot, phone, radio, megaphone, echo, hall, underwater…).
- **Beat sync:** detect the beats in your music, snap cuts to the beat, and add a zoom pulse or flash on each beat.
- **AI voice:** reads your script aloud (Kokoro, on-device; the first use downloads the model). Translated captions in 20+ languages.
- **Templates:** built-in looks for the whole video (Podcast, Vlog, Cinematic, Hype…), plus your own saved clip and text styles. Auto-reframe follows the speaker's face.
- **Effects and transform:** blur, RGB split, camera shake, zoom start→end keyframe, pan, rotate, flip, fit with a blurred background.
- **Transitions:** cross dissolve, 10 in (flash, fade, dip, zoom, whip, slide, spin, glitch…) and 5 out.
- **Sound effects:** 18 built-in sounds generated on the device, which work offline: whoosh, riser, boom, bass drop, pop, ding, glitch, typing, record scratch and more. *My library* keeps your saved sounds offline. *Online* searches Freesound.org and needs a free API key. Sounds can be placed on every cut, text or caption automatically.
- **Audio track:** music and sound effects with waveforms, volume, fades, ducking under speech, and voiceover recording.
- **Text and captions:** auto-captions (Whisper, on-device), 9 text styles, 16 in and 5 out animations, 17 fonts, text behind the subject (AI cut-out).
- **Export:** MP4 at 720p, 1080p or 1440p and 24, 30 or 60 fps. On a phone, the share sheet saves the video to Photos or sends it straight to TikTok or Instagram. Also exports captions as .srt, a GIF, audio only (WAV) and a cover image with a headline. Fix loudness sets speech to −14 LUFS. You can save and open project files.
- **Preview zoom and full screen:** a vertical slider next to the preview zooms up to 800% (also pinch, Ctrl+scroll, or Z). Drag an empty area to move around. ⛶ Full screen (or the ` key) hides the side panels so the video fills the screen; ☰ Edit and ▤ Clips open them as drawers.
- **Pull-down bar** under the preview: drag down for a bigger preview, pull all the way (or tap it) for a full-screen viewer with play/scrub — swipe down, ✕ or Esc to go back. Double-tap the bar to reset. **⛶ Watch** (or V) opens the viewer too.
- **Stock footage:** search free Pexels videos and photos (free API key) and add them as clips or full-screen b-roll.
- **On your phone:** imported clips are kept on the device, so projects reopen without re-importing. Pinch to zoom the timeline; long-press a clip for a menu.

**Open it:** https://petterm15.github.io/pcam/. On a phone, use "Add to Home Screen" or "Install app".

Your clips never leave your device. After the first visit it works offline.
- **Import menu on phones:** Camera roll, Files (iCloud Drive, Downloads, audio) or Record a video.
- **Extract audio:** select a video clip → ♪ Extract audio puts its sound on the audio track, lined up exactly, and mutes the clip. ♪ Audio in the clip list adds just the sound of any video at the playhead. Audio stays in sync during playback (small automatic speed nudges, within a frame).
- **To clip end / Match clip / To video end:** select a text, audio or layer to make it end exactly with its clip, cover the whole clip, or run to the end.
- The timeline starts after the track names, so the first clip is never hidden under them.
- **Rename:** select a clip or audio and type in the Name box (or long-press → Rename, or say “rename this to …”). ✎ in the clip list renames a file everywhere it's used. Clear the box to go back to the file name.
- **Sync bars:** a selected text, audio or layer shows ⇤ and ⇥ bars at its ends. Tap one to slide it so it starts / ends exactly on the nearest cut (tap again for the next cut). A bar turns white when that end is exactly on a cut. Dragging near a cut pulls it on, with a dashed guide line.
- **Overlays behind the person:** select a video/photo layer → Behind subject (or say “put the overlay behind the person”). Works like text behind subject, using the same AI cutout.
- **Desktop full screen:** ⛶ in the top bar (or Shift+F) hides the browser tabs and address bar; Esc leaves. If you reload while in full screen, the first click brings it back.
- **Side panels:** ◧ Clips and Edit ◨ in the top bar show / hide the left and right panels (remembered). The layout now always fits the window, so Export and the Edit panel are never cut off.
- **Reorder from the left panel:** “In your video” lists your clips in order — drag ⋮⋮ to rearrange, tap a row to jump to it. ⋯ on each clip: move up/down/start/end, rename, duplicate, extract audio, delete. ⋯ on each imported file: add, add as overlay, sound only, rename, delete file.
- **✦ Make a video:** type “make a bts recap from 1 Dec to 7 Dec” or “search my camera roll and make a day in my life”, or use the ✦ button. Pick clips from your camera roll or a folder; PCAM reads when each was filmed, keeps your dates, picks the liveliest moments and edits them (day labels, time stamps, title, optional song cut to the beat). 11 styles, plus remix / length / style changes by typing.
- **Albums & mining:** choose a whole album (iPhone: Albums → Select in the picker; computer: a folder of album sub-folders, remembered) — PCAM quick-scans every clip and keeps the best ones (sharp, well lit, lively, no near-duplicates, every day covered). The ✦ sheet also has a Script box (lines on screen + optional AI voiceover).
- **Phone:** 📝 Script tab; the preview only repaints when something changes, so it's much lighter.
- **Accounts & cloud sync (☁):** sign in with Google on iPhone and computer. Projects and clips save to each person's own Google Drive (a “PCAM” folder; PCAM can only see files it made) and pick up changes from your other device when you come back to the tab. Clips go up at full quality, or as 540p copies if you turn Full quality off. No server needed — the app owner sets up a free Google client ID once, see `GOOGLE-DRIVE-SETUP.md`.
- **Fast export, up to 4K:** Export now renders every frame on its own with the browser's video encoder (WebCodecs, through the open-source Mediabunny library in `lib/`), so it's usually faster than real time and you can switch to another tab while it works. Choose 2160p (4K) under Export. The sound is mixed separately (sped-up or slowed-down clips change pitch in this export). There's a Cancel button and a time-left estimate. Browsers without WebCodecs (older Safari) still use the real-time export.
- **Smooth 4K editing:** clips bigger than 1080p get a light 720p editing copy automatically (a proxy, made in the background and kept on the device). Editing uses the copy; export always uses the full-quality original. Switch it off under Export → Smooth 4K editing. Cloud copies are made the same fast way, so iPhone uploads no longer need a tap.
- **Slip & slide:** ⇔ Slip (Y) — drag a clip to show an earlier / later part of it without moving it. ⇄ Slide (U) — drag a clip along the timeline; the clips on each side get longer / shorter. Frame-by-frame ◀ ▶ buttons in the clip's Edit panel. Esc goes back to the normal tool.
- **Nesting:** select two or more clips (Shift+click) → ⊞ Nest. A nest moves as one (drag any of its clips) and has its own look, brightness, contrast, saturation, warmth and zoom on top of each clip's settings. Un-nest to separate them again.
- **Multicam:** ▦ Multicam → tick 2–4 recordings of the same moment. PCAM lines them up by their sound, puts them on the timeline and opens an angle viewer. Press play and tap an angle (or press 1–4) to cut to it. Each multicam clip can switch angle later from its Edit panel. Option: keep the sound of angle 1 all the way.
- **Motion tracking:** put a blur / pixelate box, sticker, overlay, shape or text on something, move the playhead to the start, then ◎ Track motion in its Edit panel. It follows the object until the item ends, the shot changes or it loses it, and writes position keyframes you can fix by hand.
- **Remove overlays fast:** right-click any text, overlay, sticker or shape on the preview (on a phone, hold your finger on it) → 🗑 Remove. Undo brings it back. The same menu has Duplicate, Trim to here, Bring to front / Send to back and Track motion.
- **Hide the raw clip:** swipe the Raw clip panel to the left to get it out of the way; tap or swipe right on ▸ Raw at the edge to bring it back.
- **📖 Guide:** a built-in instruction manual (next to Sign in, top left) with sections for every feature and a search box.
- **Big preview:** pull the bar under the preview all the way down and the edited draft fills the screen with the timeline underneath. Scroll down (or tap ▾ Timeline) to edit, drag the bar back up for the normal layout. Tap the bar for full screen.
- **Copy & paste edits (like Photos):** 📋 Copy edits on a clip, then tap clips one by one to paste, or Paste to all clips. Choose which edits come over (look & colour, framing, effects, transitions, sound, speed, keyframes). Ctrl/⌘+Shift+C / V.
- **❓ Help:** quick answers (picture quality, importing, exporting, editing) with a search box, next to 📖 Guide.
- **Same quality in every format:** export Resolution **Auto** (the default) picks 1080p, 1440p or 4K per project, so 9:16, 16:9, 1:1 and 4:5 all keep every clip's full detail. Select a clip to see how sharp it will be under Frame fill, with one-tap fixes when a format crops it too much.
