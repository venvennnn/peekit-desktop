# Build prompt: Momentiko for Mac and Windows

You are a senior desktop engineer. Build the complete app below in one continuous run, from an empty project to release-ready builds for **macOS and Windows** from one codebase. The app is called **Momentiko**.

## 1. What it does

People can't search inside their own videos. Momentiko reads the videos, screen recordings and images in the folders someone picks, then lets them type a word and jump to the exact second it was **spoken** or **shown on screen**.

Everything runs on the computer. There is no account, server, cloud AI or analytics.

**The moment that matters:** press the shortcut in any app, type "deposit", see `02:18`, press Enter, and the video plays from 02:18.

## 2. Rules for you

1. Build everything in section 14 in order without stopping for approval. Make sensible decisions yourself and record them in `DECISIONS.md`. Stop only if you truly can't continue without me, such as needing a signing certificate or a store account. Even then, finish everything else first.
   After each step, compile, run the tests, fix what fails, and commit. Never move on with a broken build. Keep `PROGRESS.md` up to date so a new session can carry on from the right place.
2. Never fake a result. No mock transcripts, hard-coded search hits, invented progress or placeholder timings in the running app. Sample data belongs only in tests and must be labelled as sample data.
3. If something can't work as described, use the best honest alternative and explain it in `DECISIONS.md`. Don't quietly simulate it.
4. Use the latest stable version of each library. Check the official documentation instead of relying on memory.
5. Before adding any library or model, check that its licence allows use in a paid, closed-source app. Record each one in `LICENSES.md`, and show them in the app.
6. Report performance only from a real computer, and name it. Never estimate a number and present it as measured.
7. Don't add network calls or features that aren't in this document. If a library forces one, record it with the reason.
8. You can only run one operating system at a time. Say clearly which one you tested on. Never claim the other works because it compiled.

## 3. Scope

**Version 1 includes**
- Videos, screen recordings and images in folders the user chooses
- Search by spoken words and on-screen text
- Search page with results, video and transcript side by side
- Quick search from any app with a keyboard shortcut
- Full player with transcript
- Background processing with a visible queue
- Free plan with a one-time unlock

**Not in version 1**
- Google Drive or any other cloud service
- Downloading videos from websites
- Accounts, sync between devices, ads, analytics or subscriptions
- Search by objects and scenes ("dog on a beach"). Leave a clean `VisualEngine` interface, but show nothing in the app.
- Linux, dark theme

## 4. Technical choices

| Area | Use |
|---|---|
| App shell | Tauri 2: Rust core, system web view for the interface |
| Interface | React, TypeScript, Vite, plain CSS variables for the design tokens |
| Database | SQLite with FTS5, accessed only from Rust |
| Speech to text | whisper.cpp through maintained Rust bindings, with quantized multilingual models |
| Speed-up | Metal on Mac. Vulkan on Windows, falling back to the processor if it isn't available or fails |
| On-screen text | PP-OCR mobile models through ONNX Runtime, the same on both systems |
| Reading video and audio | FFmpeg and FFprobe as bundled helper programs |
| Watching folders | A maintained Rust file-watching crate, plus a full check at launch |

Requirements:
- Support Windows 11 x64 and macOS 13 or later on Apple silicon. Add Windows 10 and Intel Macs only if they work without special cases, and record the result.
- Run speech and text recognition in a **separate worker process**. If it crashes, the app stays open, marks that file, and continues.
- Use an **LGPL build of FFmpeg** without GPL or non-free parts. For H.264 encoding, use the system encoders: VideoToolbox on Mac and Media Foundation on Windows.
- Bundle the models with the installer, so nothing is downloaded later.
- Keep platform code behind small interfaces: `SpeechEngine`, `TextEngine`, `PowerStatus`, `SystemShell`, `LicenceProvider`.
- Keep Tauri permissions as narrow as possible. The interface must never get general file or shell access. Set a strict content security policy.

## 5. Design

The design is finished. In this folder:
- `design/preview/`: a picture of each screen
- `design/source/`: the design's own markup. Read it for exact sizes, colours, spacing, wording and behaviour. It uses a small template format, so **rebuild it as clean React components**. Don't copy its runtime, its `{{ }}` placeholders or its sample data.
- `design/art/`: sample artwork. Use it only on the welcome and unlock screens. Everywhere else, show thumbnails from the user's own files.

If a picture disagrees with this document, this document wins.

| Screen | File |
|---|---|
| First run | `DeskWelcome` |
| Folders | `DeskFolders` |
| Home | `DeskHome` |
| Search | `DeskSearch` |
| Full player | `DeskPlayer` |
| Quick search | `DeskQuick` |
| Processing | `DeskProcessing` |
| Settings | `DeskSettings` |
| Unlock | `DeskUnlock` |

### Design tokens

| Name | Value | Use |
|---|---|---|
| Cobalt | `#1F4BFF` | Primary, sidebar, spoken matches |
| Deep cobalt | `#1233C4` | Panels on cobalt, blue text |
| Ink | `#0C1B4D` | Main text, player background |
| Yellow | `#FFD23F` | Matches, playhead, current page, main action on dark or blue |
| Coral | `#FF7A59` | On-screen text matches |
| Mint | `#8FE0C0` | Image matches, ready states |
| Ground | `#EEF2FF` | App background |
| Pale blue | `#DDE5FF` | Selected result, secondary buttons |
| Pale coral | `#FFE3DA` | On-screen labels |
| Muted text | `#4A5680` | Secondary text |

- Typeface: Figtree, bundled. Use tabular numbers for timestamps. No text below 13 px.
- Corners are large and vary with size: about 17 px on thumbnails, 26 to 30 on cards and 32 to 44 on panels. Buttons are fully rounded.
- The look is bold and colourful. Don't tone it down into a grey admin tool.
- Don't use yellow as decoration in new screens. It means "found", "you are here" or "do this".

### Window sizes

The screens are drawn at 1440 × 900. The layout must also work from 1024 × 680 up to a 4K monitor:
- Below about 1200 px wide, shrink the sidebar to icons.
- On the Search page, results and preview scroll separately. Let the user drag the divider between them.
- Check Windows display scaling at 100%, 125%, 150% and 200%.
- Remember the window size and position.

### Differences between Mac and Windows

The pictures show Windows. On each system, follow its own habits:

| | Windows | Mac |
|---|---|---|
| Window buttons | Right side, as drawn | Native buttons at the top left. Move the logo down to make room |
| Main shortcut key | Ctrl | ⌘ |
| Quick search | Ctrl + Shift + Space | ⌘ + Shift + Space |
| Background icon | System tray | Menu bar |
| Open at startup | "Start with Windows" | "Open at login" |
| Reveal a file | "Show in folder" | "Show in Finder" |
| Closing the window | Keeps running in the tray, explained the first time | Keeps running in the menu bar, explained the first time |
| Menus | Not needed | Standard app menu, including Edit, Copy and Quit |

Write "computer" instead of "laptop" in the interface. Hide battery and charging options on computers without a battery.

## 6. Folders, permissions and privacy

- Suggest folders that exist, with real counts:
  - Windows: Videos, Screen Recordings, Pictures, Screenshots, Downloads, Documents\Zoom
  - Mac: Movies, Desktop, Pictures, Downloads, Documents/Zoom
- Let people browse for a folder or drop one in. Include subfolders, and allow excluding one.
- Skip hidden and system folders, app bundles and the insides of photo library packages. Avoid loops from links.
- **Don't trigger cloud downloads.** OneDrive and iCloud can show files that aren't really on the computer. Detect these, skip them, and say how many were skipped.
- On Mac, ask for access to protected folders only when the user picks them, with a clear reason. Don't ask for Full Disk Access.
- If access is refused or a drive is unplugged, say so and offer a way to fix it. Keep the index until the user removes the folder.
- Never change, move or delete the user's original files.
- Store the database in the system's normal app data folder. Offer "Clear search index" and "Remove all Momentiko data".
- Never write transcripts, on-screen text, search terms or file names to logs. Offer "Save a problem report", which creates a file the user can read before sending it themselves.
- The app may make **one** kind of network request: checking a licence key when the user activates or deactivates it. Everything else works offline.

## 7. Data

- **Folder:** path, status, last checked
- **MediaItem:** path, name, folder, type, length, size, modified date, quick fingerprint, availability
- **IndexJob:** item, stage, status (`WAITING`, `RUNNING`, `PAUSED`, `DONE`, `FAILED`, `SKIPPED`), position reached in ms, error code, attempts, engine version
- **SpeechSegment:** item, start ms, end ms, text, language
- **ScreenText:** item, start ms, end ms, text, positions
- **AudioLevels:** item, compact loudness data for drawing the waveform
- **RecentSearch:** text, date

Rules:
- Times are always milliseconds in the original video.
- If a file is renamed or moved inside the chosen folders, recognise it by its fingerprint and keep its text. Don't process it again.
- Process changed files again. Remove the text of deleted files.
- Use database migrations and test each one. Recover safely from a sudden power loss.
- Allow only one running copy of the app. Opening it again brings the window forward.

## 8. Processing

Everything is resumable. A 40-minute video interrupted at minute 25 continues from about minute 25.

**Order:** images first, then videos, newest first.

**Speech**
1. Use FFmpeg to stream 16 kHz mono audio. Never hold a full recording in memory.
2. Skip silence with voice activity detection.
3. Transcribe in chunks of about 30 seconds with a small overlap. Remove duplicated words at the joins.
4. Save each segment as soon as it is ready.
5. Whisper can invent text during silence or music. Filter it using the no-speech score, repetition checks and voice detection.
6. A video with no sound is normal, not a failure.

**On-screen text**
1. Sample about one frame per second at a readable size.
2. Skip frames nearly identical to the last one, using a cheap image hash.
3. Recognise text on the rest. When the same text stays on screen, store one entry with a start and an end.
4. For images, run once at full useful resolution and respect rotation.

**Speech models**
- Bundle two quantized multilingual Whisper models: `base` (faster) and `small` (more accurate).
- On first run, do a short real speed test with a bundled, licensed recording and pick one. The user can switch in Settings.

**Languages**
- Start with English and Hindi, including the two mixed together. Detect the language per chunk, and let the user set a preferred one.
- For on-screen text, support Latin and Devanagari scripts. Include the Tamil text model too if the licence and size allow.
- Label Tamil "experimental" in Settings until I have tested it with real recordings.

**Being a good guest**
- "Process only when plugged in" is on by default and applies to videos. "Process now" overrides it.
- Run one heavy job at a time, at low priority, leaving at least two processor cores free.
- Slow down when other apps are busy. Pause when the battery is under 20%.
- Handle sleep, wake, shutdown and full disks without losing finished work.
- Show progress from the real position in the file. Show a time estimate only after enough real work has been measured.

## 9. Search

- Search speech, on-screen text, image text and file names together.
- Update as the user types, after about 100 ms. Cancel searches that are out of date.
- Support several words, prefixes and "exact phrases". Offer light typo tolerance only when nothing matches exactly.
- Ignore case and accents. No input may ever crash the query.
- Store a second, Latin-letter version of non-Latin text, so a search typed in English letters can find Hindi speech. Test it with real examples and report how well it works.
- Group matches by file. Rank exact phrases first, then more matches, then newer files.
- Filters: All, Videos, Spoken Audio, On-Screen Text, Images.
- Target: under 100 ms with 5,000 videos indexed. Prove it with a generated benchmark database kept out of the app.

## 10. Screens

1. **First run.** "Choose folders" leads straight to Folders. The user reaches Home in two steps.
2. **Home.** Search field, recent searches, "Jump back in" with real recent moments, and collections by folder. Hide any section with nothing in it.
3. **Search.** Results on the left. Video, waveform and transcript on the right. Selecting a result loads the preview without leaving the page. The current transcript line highlights and scrolls during playback, but stops scrolling while the user is reading elsewhere. For images, show the image with the matching area marked.
4. **Full player.** Large video, waveform with match markers, next and previous match, transcript and on-screen text.
5. **Quick search.** A small window that opens over any app in under 200 ms. Keep it ready in the background. Arrows choose, Enter opens at that moment, Esc closes and returns focus to the previous app. Open it on the screen where the pointer is.
6. **Folders.** Real folders with counts, thumbnails, switches and drop to add.
7. **Processing.** Progress ring, Process now or Pause, and a table of files with status, Skip, Retry and Open. Keep it smooth with thousands of rows.
8. **Settings.** Model choice, real storage sizes, language, power, startup, quick search shortcut, keyboard shortcuts, licence, open-source licences and privacy.
9. **Unlock.** See section 12.

Also build what the pictures don't show: nothing indexed yet, no matches, folder missing, access refused, file moved, unsupported video, disk full, shortcut already taken and helper process stopped. Each one says what happened and what to do next. When nothing matches while files are waiting, say how many are waiting and offer Process now.

**Actions**
- **Copy text:** copies the matched line.
- **Share a 15-second clip:** makes a clip around the match and saves it as a new file. On Mac, offer the system share menu. On Windows, reveal the file and copy it to the clipboard.
- **Show in folder / Finder:** selects the original file.

**Waveform:** draw it from the stored loudness data. Until that exists, show a plain line with the match markers. Never draw random bars.

**Video playback**
- Use the web view's own video player when it supports the file.
- The two systems support different formats, so test each file. If it can't play, make a temporary H.264 copy with FFmpeg around the chosen moment, then continue in the background. Tell the user it's being prepared.
- Limit the temporary copies to 2 GB and delete the oldest first.
- Test MP4, MOV, MKV and WebM, with H.264, HEVC, VP9 and AV1, including iPhone and OBS recordings.
- Seeking must land within half a second of the chosen moment.

**Keyboard and accessibility**
- Every feature works from the keyboard. Follow the shortcuts on the Settings screen, using ⌘ on Mac.
- Space plays or pauses, except while typing in a field.
- Let the user change the quick search shortcut. If another app already uses it, say so. Don't request the Mac Accessibility permission unless it's truly required, and record why.
- Support Narrator and VoiceOver, 200% text, visible focus and reduced motion.
- Never rely on colour alone. Every match type also has an icon and a label.

## 11. Speed targets

Measure these on real computers and report the results:
- Opens to a usable window in under 2 seconds
- Uses under 300 MB of memory when idle, and close to no processor time
- Typing and scrolling stay smooth while a video is processing

Add a **Speed check** page in development builds only. It lets me pick a video, runs both speech models, and shows the measured time, peak memory, whether the graphics card was used, and both transcripts.

## 12. Free plan and unlock

- Free: the 20 latest videos, unlimited images, and every search and player feature.
- "Latest" is a moving window based on the file's modified date. When a newer video arrives, it enters the window and the oldest one leaves.
- Failed, skipped and deleted videos don't use up a place.
- On the free plan, never process videos outside the window.
- When a video leaves the window, keep its text on the computer but lock it. Unlocking makes it searchable at once, with no reprocessing.
- If a search also matches locked videos, show one line such as "3 more matches in older videos". Use the real count and don't reveal the matching text. Hide the line when the count is zero.
- Keep the number 20 in one constant.
- The unlock is a **one-time purchase with a licence key**. "Unlock" opens the checkout page in the browser. The user pastes the key into the app, it is checked online once, and then the app works offline for good.
- Put the payment service behind `LicenceProvider`. Build the first version for Dodo Payments, using its current documentation and test mode. Read the checkout address and price from one config file. Until I fill it in, show `[YOUR PRICE]` and keep the checkout button disabled in release builds.
- Never put a secret API key in the app. If a step needs one, choose a method that doesn't, and explain it.
- Allow 3 computers per key, with a way to release one. Handle wrong, used-up and refunded keys, and no internet, in plain words.
- Store the activation in the system's secure storage: Keychain or Windows Credential Manager.
- "Restore purchase" lets the user enter their key again.

## 13. Packaging

- **Windows:** make an installer for testing, and an MSIX package for the Microsoft Store.
- **Mac:** make a DMG. Prepare Developer ID signing, hardened runtime and notarization, including for every bundled helper program.
- Add a GitHub Actions workflow that builds and tests on both Windows and macOS machines, and saves the installers. Read signing details only from repository secrets, and still produce an unsigned test build without them.
- Never commit keys or certificates.
- No automatic updates in version 1. "Check for updates" opens the website.
- Uninstalling must not touch the user's videos.

## 14. Build order

Do all of these in one run.

1. **Foundation.** Project, theme, navigation, sidebar, window behaviour on both systems, database, and the build workflow.
2. **Engines.** FFmpeg, speech and text recognition in the worker process, proven by tests on short, licensed recordings.
3. **Folders and processing.** Picking, watching, the resumable queue, power rules and the Processing screen.
4. **Search.** Index, ranking, filters, Home and Search.
5. **Player.** Playback, temporary copies, waveform, transcripts, match navigation, copy and share clip.
6. **Quick search.** Shortcut, small window, tray and menu bar.
7. **Settings and states.** All settings, plus every empty and error state.
8. **Unlock.** The free window, locked matches, licence keys and the unlock screen.
9. **Release.** Speed, accessibility, tests, installers and draft store text.

## 15. Tests

**Automated, on both systems**
- Search: ranking, phrases, special characters, Hindi and Latin-letter matching
- Processing: joining chunks, removing duplicates, resuming, and moved, changed or deleted files
- Time accuracy: within 1 second for speech and 1.5 seconds for on-screen text
- Paths with spaces, emoji, Hindi and Tamil names, very long Windows paths and network drives
- Free window, locked matches and licence states, using the payment service's test mode
- Main journey: add a folder, process, search, select a time, and the player starts there

**By hand**
- Sleep, restart, unplugging and force quitting during processing
- Removing a drive or a folder's permission while it is in use
- Two monitors with different scaling
- The whole journey with the internet off
- An overnight run with at least 200 videos

Use recordings I provide or files with a clear licence. Keep a list of where each one came from.

## 16. Start now

1. Read this whole document. Look at every picture in `design/preview`, then read the matching file in `design/source`.
2. Write a short plan, with library and model versions and licences, into `DECISIONS.md`. Note anything here that looks wrong and how you'll handle it.
3. Start building straight away and continue until section 14 is complete. Don't wait for me to approve the plan.

When you finish, give me:
- How to install and run it on Windows and on Mac
- What you confirmed by running it, and on which system
- What you could **not** confirm
- Anything unfinished, stated plainly
- The exact steps left for me: developer accounts, signing, the payment product, the price and the stores
