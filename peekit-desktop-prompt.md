# Build prompt: Peekit for Mac and Windows

You are a senior desktop engineer. Build the complete app below in one continuous run, from an empty project to release-ready builds for **macOS and Windows** from one codebase. The app is called **Peekit**. Its app identifier is `[YOUR APP ID]`. If I haven't filled it in, use `com.example.peekit`, keep it in one place, and remind me at the end.

## 1. What it does

People can't search inside their own videos. Peekit reads the videos, screen recordings and images in the folders someone picks, then lets them type a word and jump to the exact second it was **spoken** or **shown on screen**.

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
8. Match the design **and the motion** in `design/peekit-app.html`. The right features with plain page changes is not finished.
9. You can only run one operating system at a time. Say clearly which one you tested on. Never claim the other works because it compiled.

## 3. Scope

**Version 1 includes**
- Videos, screen recordings and images in folders the user chooses
- Search by spoken words and on-screen text
- One search page where results rearrange as the user types
- Quick search from any app with a keyboard shortcut
- Player with sound wave and transcript side by side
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
| Motion | The prototype's own small spring class, moved to TypeScript. No animation library |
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

The design is a **working prototype**, not a set of pictures:

- `design/peekit-app.html`: open it in a browser and use it. It opens in the desktop layout.
- `design/source/`: the same thing as readable code. `src.html` has the layout and styles, and `app.js` has all behaviour and motion.
- `design/art/art.json`: the drawings. They are SVG text. Use only `call` on the welcome screen, and `paint`, `pasta` and `router` on the unlock sheet.
- `design/preview/`: pictures of the desktop screens.

The interface here is also web technology, so **reuse the prototype's CSS values, spring class, character and motion code directly**. Organise them into clean, typed React components. Keep moving values outside React state, as the prototype does, so an animation never re-renders the page. Leave out all sample content.

If the prototype disagrees with this document, this document wins.

### Where the prototype uses stand-ins

The prototype has no real videos, so some things in it are drawn. Build the real version of each:

| In the prototype | In the real app |
|---|---|
| Eight illustrated sample videos and their words | The user's own files. Only the welcome and unlock drawings may ship, never as if they were the user's videos. |
| Illustrated thumbnails | A real frame from the video. In results, use the frame at the matching second. |
| People in the drawings blink and talk | Drawing trick only. Don't recreate it or animate the user's footage. |
| Bar heights made from a formula | Real loudness saved during processing. Until it exists, show a plain line with the match markers. |
| Words light up at a guessed speed | Real word times from Whisper. If a line has none, light the whole line at once. |
| Library progress on a timer | Real position in the file. |
| "3 more matches", "46 videos", "14 of 20" | Real counts. Hide the line when the count is zero. |
| "Opens the ... in the real app" messages | The real action. |
| Desktop, Phone and Welcome bar at the bottom | Preview tool only. Leave it out. |

### The character

He is a yellow playhead with a face, and he is the app's signature. Draw him from the SVG in `design/source/app.js` (function `blip`), not as a bitmap.

| Mood | When |
|---|---|
| Idle, small smile | Nothing is happening |
| Looking | The user is typing or dragging. His eyes follow the text cursor or finger |
| Happy, closed eyes and open mouth | A match is found, he lands on one, or a video is ready |
| Lost, tilted with a flat mouth | Nothing matches |
| Listening, eyes closed | A video is being processed |
| Asleep | Processing is paused |

- He only reacts to real events. When nothing happens he only blinks, now and then.
- He never speaks, never blocks a tap and never delays an action.
- Hide him from screen readers.

### Motion

Good motion is the main reason for this redesign, so build it with the same care as the features. **Springs, not timed curves**, for everything that moves from one place to another.

Rules:
1. Every movement can be interrupted. If the user acts halfway, it changes direction from where it is and keeps its speed.
2. Never wait for an animation before accepting input or showing data.
3. Things leave the way they came.
4. React when the finger or button goes down, not when it lifts.
5. No decorative loops and no fade-in-on-scroll effects.
6. With reduced motion on, jump straight to the final state. Everything must still work.
7. No dropped frames on the main journey, even while a video is processing.

The values below come from the prototype's `Spring` class. Damping 1 never overshoots, and response is roughly how long it takes.

| Movement | Damping | Response (s) | Details |
|---|---|---|---|
| Cards moving to new places | 0.78 | 0.46 | Best match first, each 28 ms after the last. Lean up to 6° in the direction of travel |
| Card appearing | 0.70 | 0.38 | Scale 0.82 to 1 with a fade. New cards rise 70 |
| Card leaving | 1.00 | 0.20 | Scale and fade out |
| Search bar docking to the top | 1.00 | 0.42 | He ducks behind the bar, then pops up inside it at small size |
| Picture opening into the player | 0.80 | 0.46 | Swings along a slight arc. The results behind shrink to 93% |
| Picture closing | 0.86 | 0.36 | Same path back into its card, then a tiny squash |
| Playhead following a seek | 1.00 | 0.28 | The sound wave swells around it |
| Leap to another match | 1.00 | 0.36 to 0.60 | Longer jumps take longer. He arcs over the wave, turns once if the jump is over 110 wide, then squashes on landing |
| Transcript scrolling to the current line | 1.00 | 0.50 | Stops while the user is scrolling |
| Selector pill (tabs and filters) | 1.00 | 0.26 | Slides and changes width |
| Unlock sheet | 0.86 | 0.36 | Can be dragged down to close |
| Peeking up over the search bar | 0.42 | 0.42 | Last step of the peek below |

**Moments to get exactly right**, in order of importance:

1. **Search.** As the user types, cards that don't match shrink away while the rest glide into place. A yellow highlighter swipes across each found word (0.42 s, once per word, not again on every letter). Match counts roll like a counter.
2. **Open.** The tapped picture *is* the player. It grows from its card with no cut, black flash or loading screen. Keep the still frame on top until the video's first frame is ready. The sound wave grows outward from the matching second, and transcript lines follow one after another from the current line.
3. **Next match.** He leaps along the wave to the next match. When he lands, a ripple runs outward through the bars.
4. **Drag the wave.** The playhead stays under the finger or pointer, leans slightly with speed and snaps to nearby matches.
5. **The peek, on launch.** Fingers grip the top edge of the search bar. His eyes rise, he looks left, then right, then pops up. About 1.1 s in total, and typing at any point ends it at once. Tapping him makes him duck and do it again.
6. **Library.** Waiting videos are grey. Colour wipes across each one as it is processed, following real progress. When one finishes, its tick pops, its bar in the progress wave jumps, and the count rolls.
7. **All ready.** A burst of coloured bars, only when the queue goes from having work to having none after the user's first setup or a Process now. Never for a single new video.
8. **Welcome.** He hops along a sound wave while colour spreads over a dark video, lands on the word "deposit", then the blue screen opens as a round peephole into the app.
9. **Skim on hover.** Moving across a picture shows the frame at that point, with a time label and a sound wave that swells under the pointer. While searching, it snaps to matches only. Click to open there. Use the stored preview frames, so it never waits for a video to load.

**Quick search opens with no animation at all.** People will use it many times a day, so it should simply be there.

### Design tokens

| Name | Value | Use |
|---|---|---|
| Cobalt | `#1F4BFF` | Primary buttons, spoken matches, progress, welcome background |
| Deep cobalt | `#1233C4` | Links, edge under blue buttons |
| Ink | `#0C1B4D` | Main text |
| Player background | `#081335` | Behind the player |
| Yellow | `#FFD23F` | The character, highlighted words, playhead, main action |
| Deep yellow | `#DDA800` | Edge under yellow buttons |
| Coral | `#FF7A59` | On-screen text matches |
| Mint | `#8FE0C0` | Ready, image matches |
| White | `#FFFFFF` | App background |
| Wash | `#F4F6FD` | Selectors, quiet panels |
| Line | `#E3E8F6` | Dividers |
| Muted text | `#56618A` | Secondary text |

- Typeface: Figtree, bundled. Page headlines 44 to 56 px at weight 800 with tight letter spacing, body 15 to 17 px, nothing below 13 px. Use tabular numbers for times.
- Corners: pictures 20 px, buttons 17 px, search bar 22 px, sheet 36 px.
- Main buttons have a solid darker edge 4 px deep. They sink when pressed.
- White page, colourful content. Yellow, coral and mint carry meaning, so don't use them as decoration.
- Words sit under a picture, never on it, except the duration.

### Window sizes

The prototype was tuned at 1440 × 900. The layout must also work from 1024 × 680 up to a 4K monitor:
- Results use three columns, and four above about 1250 px of content width. The prototype does this already.
- Ignore the prototype's phone layout below 860 px. The window can't get that small.
- Check Windows display scaling at 100%, 125%, 150% and 200%.
- Remember the window size and position.

### Differences between Mac and Windows

The prototype has no window frame. On each system, follow its own habits:

| | Windows | Mac |
|---|---|---|
| Window buttons | Native style, top right. Keep the navigation clear of them | Native buttons at the top left. Move the logo right to make room |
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
- Store the database in the system's normal app data folder. Offer "Clear search index" and "Remove all Peekit data".
- Never write transcripts, on-screen text, search terms or file names to logs. Offer "Save a problem report", which creates a file the user can read before sending it themselves.
- The app may make **one** kind of network request: checking a licence key when the user activates or deactivates it. Everything else works offline.

## 7. Data

- **Folder:** path, status, last checked
- **MediaItem:** path, name, folder, type, length, size, modified date, quick fingerprint, availability
- **IndexJob:** item, stage, status (`WAITING`, `RUNNING`, `PAUSED`, `DONE`, `FAILED`, `SKIPPED`), position reached in ms, error code, attempts, engine version
- **SpeechSegment:** item, start ms, end ms, text, language
- **ScreenText:** item, start ms, end ms, text, positions
- **SpeechWord:** segment, start ms, end ms, position in the text, when the engine provides it
- **PreviewFrames:** item, up to 60 small frames spread through the video, for skimming on hover. Count them in the storage shown in Settings
- **AudioLevels:** item, compact loudness data for drawing the sound wave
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
4. Save each segment as soon as it is ready, with word times where Whisper provides them. Save loudness levels during the same pass.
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
- Filters: All, Spoken, On screen, Images. Grey out a filter that has no matches.
- Target: under 100 ms with 5,000 videos indexed. Prove it with a generated benchmark database kept out of the app.

## 10. Screens

There are three pages: **Search, Library, Settings**, chosen from the bar at the top right.

1. **Welcome.** Blue screen, "Find the moment", "Choose folders". Shown once, with a replay in Settings. The button opens Library at the folder list, with suggested folders ready to switch on.
2. **Search, before typing.** "What did you see or hear?", the character peeking over the search bar, the user's recent searches, and "Jump back in" with recently watched moments, or the newest videos if there are none. Hide a section that has nothing in it.
3. **Search, with results.** The same page and the same cards, rearranged. Each picture keeps its own shape. Under each: the matching line with the word highlighted, the file name, and one button per match with its icon and time. Clicking a time opens exactly there.
4. **Nothing found.** The character looks lost. Say how many videos are waiting and offer "Process them now". If none are waiting, suggest another word.
5. **Player.** Picture and sound wave on the left, transcript on the right with two tabs: Spoken and On screen. Previous match, play, next match, Copy, Share clip, and Show in folder or Finder.
   - The transcript reads like song lyrics. The current line is bright, and words light up as they are said.
   - If the user scrolls the transcript, stop following and show "Back to now".
   - Images open in the same way, with the matching area marked.
   - Add a full-screen button. The prototype doesn't have one.
6. **Quick search.** Drawn in the prototype under Ctrl or ⌘ + K. In the real app, the same panel is also a small window that opens over any app in under 200 ms with the system-wide shortcut. Keep it ready in the background. Arrows choose, Enter opens at that moment, Esc closes and returns focus to the previous app. Open it on the screen where the pointer is.
7. **Library.** The character, "14 of your 20 latest videos are ready", a sound wave where each bar is one video, and Process now or Pause. Then "Up next", failures with a plain reason and Retry, Skip on waiting videos, and folders with switches, real counts and drop to add. Keep it smooth with thousands of files. After unlocking, when there may be hundreds of videos, keep 20 bars and show the share that is ready.
8. **Settings.** Plan, processing rules, speech accuracy (Faster or More accurate), spoken language, startup, quick search shortcut, privacy, real storage used, clear search index, licence key, open-source licences and replay the welcome.
9. **Unlock sheet.** See section 12.

Also build what the prototype doesn't show: nothing processed yet, folder missing, access refused, file moved, unsupported video, disk full, shortcut already taken and worker process stopped. Each says what happened and what to do next.

**Actions**
- **Copy:** copies the current line.
- **Share clip:** makes 15 seconds around the match and saves it as a new file. On Mac, offer the system share menu. On Windows, reveal the file and copy it to the clipboard.
- **Show in folder or Finder:** selects the original file.

**Video playback**
- Use the web view's own video player when it supports the file.
- The two systems support different formats, so test each file. If it can't play, make a temporary H.264 copy with FFmpeg around the chosen moment, then continue in the background. Tell the user it's being prepared.
- Limit the temporary copies to 2 GB and delete the oldest first.
- Test MP4, MOV, MKV and WebM, with H.264, HEVC, VP9 and AV1, including iPhone and OBS recordings.
- Seeking must land within half a second of the chosen moment.

**Keyboard and accessibility**
- Every feature works from the keyboard. Esc closes the player, sheet or search. F3 and Shift + F3 move between matches, and / jumps to the search bar. Add ⌘ or Ctrl + F for search. Use ⌘ on Mac.
- Space plays or pauses, except while typing in a field.
- Let the user change the quick search shortcut. If another app already uses it, say so. Don't request the Mac Accessibility permission unless it's truly required, and record why.
- Support Narrator and VoiceOver, 200% text, visible focus and reduced motion.
- Never rely on colour alone. Every match type also has an icon and a label.

## 11. Speed targets

Measure these on real computers and report the results:
- Opens to a usable window in under 2 seconds
- Uses under 300 MB of memory when idle, and close to no processor time
- Typing, scrolling and all motion stay smooth at the screen's refresh rate while a video is processing, including on 120 Hz screens

Add a **Speed check** page in development builds only. It lets me pick a video, runs both speech models, and shows the measured time, peak memory, whether the graphics card was used, and both transcripts.

## 12. Free plan and unlock

- Free: the 20 latest videos, unlimited images, and every search and player feature.
- "Latest" is a moving window based on the file's modified date. When a newer video arrives, it enters the window and the oldest one leaves.
- Failed, skipped and deleted videos don't use up a place.
- On the free plan, never process videos outside the window.
- When a video leaves the window, keep its text on the computer but lock it. Unlocking makes it searchable at once, with no reprocessing.
- If a search also matches locked videos, show one line such as "3 more matches in older videos". Use the real count and don't reveal the matching text. Hide the line when the count is zero.
- Keep the number 20 in one constant. If the user has fewer than 20 videos, show the real total.
- Wording, from the design: "Search all your videos. Your images and 20 latest videos stay free. Unlock every older video with one payment. No subscription."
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

1. **Foundation.** Project, theme, the spring class, the character with all his moods, navigation, window behaviour on both systems, database, and the build workflow.
2. **Engines.** FFmpeg, speech and text recognition in the worker process, proven by tests on short, licensed recordings.
3. **Folders and processing.** Picking, watching, the resumable queue, power rules and the Library page.
4. **Search.** Index, ranking, filters and the Search page, including the card motion and skimming on hover.
5. **Player.** The opening and closing motion, playback, temporary copies, sound wave, transcripts, match navigation, copy and share clip.
6. **Quick search.** Shortcut, small window, tray and menu bar.
7. **Settings and states.** All settings, plus every empty and error state.
8. **Unlock.** The free window, locked matches, licence keys and the unlock screen.
9. **Motion pass.** Run the prototype and the app side by side. Go through every row in the motion table and every moment in section 5, on the system you have, and fix the differences.
10. **Release.** Speed, accessibility, tests, installers and draft store text.

## 15. Tests

**Automated, on both systems**
- Search: ranking, phrases, special characters, Hindi and Latin-letter matching
- Processing: joining chunks, removing duplicates, resuming, and moved, changed or deleted files
- Time accuracy: within 1 second for speech and 1.5 seconds for on-screen text
- Paths with spaces, emoji, Hindi and Tamil names, very long Windows paths and network drives
- Free window, locked matches and licence states, using the payment service's test mode
- Interrupting motion: typing during a rearrange, closing while opening, dragging during a leap. Nothing may stick, jump or end in the wrong place
- Reduced motion: the whole journey still works
- Main journey: add a folder, process, search, select a time, and the player starts there

**By hand**
- Sleep, restart, unplugging and force quitting during processing
- Removing a drive or a folder's permission while it is in use
- Two monitors with different scaling
- The whole journey with the internet off
- An overnight run with at least 200 videos

Use recordings I provide or files with a clear licence. Keep a list of where each one came from.

## 16. Start now

1. Read this whole document. Open `design/peekit-app.html` in a browser and use every screen. Then read `design/source/app.js`, which holds the exact motion, and look at `design/preview`.
2. Write a short plan, with library and model versions and licences, into `DECISIONS.md`. Note anything here that looks wrong and how you'll handle it.
3. Start building straight away and continue until section 14 is complete. Don't wait for me to approve the plan.

When you finish, give me:
- How to install and run it on Windows and on Mac
- What you confirmed by running it, and on which system
- What you could **not** confirm
- Anything unfinished, stated plainly
- The exact steps left for me: the app identifier, developer accounts, signing, the payment product, the price and the stores
