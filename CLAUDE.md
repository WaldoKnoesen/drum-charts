# Drum Chart Library: notes for Claude

A single-page app for a church drummer: a song library with section-by-section drum notation, plus an AM and a PM set list. It is read on stage, mostly on an iPad. The phone is the backup when the iPad battery is dead, so every screen must work on both.

## How it fits together
- Static files on GitHub Pages, served from the root of `main`. No build step or framework. A commit to `main` goes live.
- `index.html`: all markup, CSS and app code (plain ES5-style JavaScript in one IIFE).
- `config.js`: public Firebase web settings. Not secret.
- `sdk/`: Firebase 13.5.1 compat builds, stored here so the page works offline.
- `sw.js`: service worker. Page files are network-first with a 3 second limit; `sdk/` and fonts are cache-first.
- `firestore.rules`: a copy of the live rules. They must be published by hand in the Firebase console.
- Data: Firestore collection `songs` in project `drum-charts-fb8e5` (free Spark plan).

## Song document
`id, name, artist, bpm, timeSig, structure, reference, tag, track, amNumber, pmNumber, chart: {rows: [{text, color, note?}], videoUrl, note?}, notionUrl, origin, createdTime, updatedAt, syncedAt`

- A song is in a set only if `amNumber` / `pmNumber` is not null. The two are independent: changing one set must never touch the other.
- `number` and `ampm` on older songs are leftovers from before the AM/PM split. Do not use them.
- `chart.note` is not shown in the edit form. Saving must keep it.
- Row colour always comes from the section name (`colorForSection`).

## Behaviour the owner asked for
- Removing a song renumbers the rest of that set 1..n.
- Adding from search asks for the Set #, then moves later songs down.
- Save keeps the edit page open and shows "Saved." Cancel then reads "Done".
- Edit page: Cancel, song name and Save stay at the top, clear of the keyboard. Leaving with unsaved changes asks first.
- Editing has three steps: Song info, Sections (their order), What to play. Most time goes into What to play, so a song that already has sections opens there, a song without any opens on Sections, and only a new song starts on Song info. The steps can be tapped in any order, and Save works from each.
- Sections has the functions of Planning Center's sequence editor, not its looks: the song sequence runs across the top, the choices to tap are underneath. No wasted space: the sequence box is only as tall as its sections, and buttons are only as wide as their text. Each tap adds to the end, without the keyboard. The choices stand in the order a song usually runs, Intro to Ending. Less common sections and own names are under More. Verse, Chorus and Bridge start as just their name; once used, the next number appears beside them, and tapping "2" makes the plain one "Verse 1" and adds "Verse 2". Tapping the name again repeats it, because most songs repeat a plain "Chorus".
- Every section in the sequence has its own X, and removing can be undone. Tapping one only chooses where new ones go: no bar or panel may appear. Holding and dragging moves it. x2 and Rename sit in the heading line and work on the chosen section, or else the last one.
- Section colours are strong, solid and easy to tell apart.
- What to play looks like the finished chart.
- The section colours listed under All Songs must match `SECTION_COLOR_MAP`.
- With editing on, tapping a song in the AM or PM set opens it for editing (on the tapped section, if one was tapped), and Done goes back to the same place in that set. With editing off, tapping a song's sections in a set does nothing and the video button is hidden: this is the safe mode for playing, so a scroll taken for a tap can't open anything. Tapping the song's number or title still opens it for editing, on a device that is logged in; editing stays off after Done. All Songs still opens songs.
- With editing on, tapping a section on a song's page opens its notes for editing.
- The text size control affects only the "what to play" text, in the sets and on the song page. Section labels are vertically centred.
- In a set, the bar with the song jump buttons and text size stays on screen while scrolling. On a phone the buttons show numbers only.
- In a set on a phone, the song title, BPM, time and buttons stay on one line; a long title is cut short with "…".
- The sets don't show the artist. It is in All Songs and on the song's page.
- BPM and time signature are always side by side.
- All Songs: search, sort, Columns, Clear sets and Add share one line at every size, and it stays on screen while scrolling. On a phone the buttons are icons.
- In All Songs, each row's text is centred vertically whichever columns are hidden.
- Song list layouts: table above 1000px, two-line rows on an upright iPad, and the same with the notation underneath at 700px and below.
- Buttons are at least 44px tall, and form text is at least 16px so iPads and phones don't zoom in when typing.
- The remove button is just an X. The notation boxes have no placeholder text.
- The header is one row: drum logo, AM / PM / All Songs, lock icon. No title text on screen.
- Tapping the drum logo opens Settings; tapping it again, or the back button, returns to the same place. Settings holds the colour schemes. It works without logging in.
- Colour schemes are kept per device. "Match device" is the default and follows the light or dark setting. A section keeps its colour family in every scheme (verse red, chorus yellow, and so on).
- The lock switches editing on and off. It asks for the passcode only if this device is not logged in. Logging out is a separate button at the bottom of All Songs.
- The header buttons are hidden while a song is being edited, so a stray tap can't lose the edits.
- No Claude login anywhere.

## Rules for changes
- **Must run on iPadOS 17.7 Safari** (iPad 6th gen, which cannot be updated further). Check browser support before using newer CSS or JavaScript, including when upgrading Firebase.
- **Must keep working offline.** Firestore write promises do not settle while offline, so never block the interface on one. See `saveSong`.
- New page files must be added to `FILES` in `sw.js`. When anything in `sdk/` changes, also change the `CACHE` name.
- Changes to several songs go through `commitUpdates` so they all save or none do.
- Escape song text with `escapeHtml` before putting it in HTML.
- Editing is one shared Firebase user, `editor@example.com`. The address appears in both `index.html` and `firestore.rules` and must match.
- The repository is public: no passcode, service account key or song backup.
- Never test against the live database. Use the test below.

## Tests
Needs Node and a Chromium browser. Before the first commit from a computer, add a `.gitignore` containing `node_modules`.

```
cd tests
npm install
npx playwright install chromium
npm test
```

This uses a local sign-in emulator and made-up songs. It covers locking, set numbering, saving, offline use and page updates. It does not cover the Firestore rules, syncing to the server or Safari; check those on the iPad.

## Status
- Live since 24 December 2026 with 139 songs. Viewing and editing confirmed on the iPad.
- Offline support passes the tests. Still to confirm on the iPad: opening in Airplane Mode, and an offline edit syncing once back online.
