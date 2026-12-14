# Shipping XRaySavvy with one script

Run these from the repo folder (`/workspace/xraysavvy`). The script does the repeat steps so you (and the AI) do not have to.

## The 3 commands

1. **See where things stand**
   `python3 tools/ship.py status`
   Shows the current build number, how many commits are not pushed yet, and whether xraysavvy.com is running the same build.

2. **Preview (nothing goes live)**
   Make your edits first, then:
   `python3 tools/ship.py preview -m "what changed in plain English"`
   It will: bump the build number and the `?v=` cache pins, run the unit tests, run the browser checks, take iPhone screenshots (390, 360 and 430 wide) into `/workspace/my-decks-mockups/verify/`, and make ONE commit as Surge7210. It **never pushes**.
   If anything fails it stops and says what failed (no commit is made).

3. **Ship (goes live)** - only after you say "ship it"
   `python3 tools/ship.py ship`
   It runs the tests again, does a normal `git push` (never force), then checks xraysavvy.com every 15 seconds (up to 5 minutes) until the new build shows up, and prints `LIVE CONFIRMED`.
   Want to rehearse? `python3 tools/ship.py ship --dry-run` does everything except the real push.

## Useful options for preview

| Option | What it does |
| --- | --- |
| `--no-commit` | Do everything except the commit (files stay bumped; undo with `git checkout -- <files>`) |
| `--e2e all` / `--e2e none` / `--e2e library-flow,edit-flow` | Which browser checks to run. Default `fast` = library, edit, dup, ambience-resume (about 45 s). `all` takes about 6 minutes |
| `--no-shots` | Skip screenshots |
| `--pages upload.html` | Screenshot only these pages (default: index.html and upload.html) |
| `--files a.js b.html` | Treat these files as changed (default: every modified tracked file) |
| `--no-pull` | Skip the `git fetch` / `git pull --rebase` step |

`python3 tools/ship.py --help` and `python3 tools/ship.py preview --help` list everything.

## What the script changes for you

- **Build marker** `<!-- build:YYYYMMDDx -->` on index.html and upload.html (and admin.html if you changed it). Format is today's date (Central time) plus a letter; the letter goes up (a, b, c...) for each build that day.
- **study-zen.js?v=** on index.html and upload.html is always set to the new build (a unit test requires this).
- **Other `?v=` pins** for each changed file: build-style pins (e.g. `my-library.js?v=20261212e`) get the new build; number pins (e.g. `auth.js?v=19`) go up by 1.
- A pin that is already different from the last commit is left alone, so running preview twice does not double-bump.

## Safety rules built in

- It never pushes in `preview`, never force-pushes, and never uses `git add -A`. Only the changed tracked files (and files you list with `--files`) are staged, and `.whl` files are never staged.
- `git pull --rebase` only runs when you have no uncommitted changes; otherwise it prints a warning and skips.
- `ship` refuses if tests fail, if you have uncommitted changes, or if GitHub has commits you do not have yet.

## Limits

- Screenshots are of the signed-out view. The signed-in owner view is covered by `library-flow`, which saves its own screenshots to `verify/ship-<build>-e2e/`.
- Only pages in the repo root are checked for pins. New asset types or pins in other forms (for example a version set in JavaScript) need a manual bump.
- The live check needs internet access to xraysavvy.com and GitHub.
