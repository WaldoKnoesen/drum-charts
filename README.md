# Drum Chart Library

Drum charts and AM/PM set lists that open on any device, including older iPads, with or without internet.

**Live site:** https://waldoknoesen.github.io/drum-charts/

- Anyone with the link can view. Editing needs the passcode.
- Songs are stored in Firebase (project `drum-charts-fb8e5`), not in this repository.
- Every change committed to `main` goes live through GitHub Pages after a minute or two.

## Common tasks

| Task | How |
|---|---|
| Forgotten passcode | In Firebase > Authentication > Users, delete `editor@example.com` and add it again with a new password. Songs are not affected. |
| Change the database rules | Edit `firestore.rules` here, then paste it into Firebase > Firestore > Rules and publish. Committing alone does not change the live rules. |
| Run the tests | See `CLAUDE.md`. |

This repository is public. Never add the passcode, a Firebase service account key or a song backup to it.
