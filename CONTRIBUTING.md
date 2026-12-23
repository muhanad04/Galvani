# Working on Galvani

You need Node 22+ and Python 3.9+. The app itself has no runtime packages.

```sh
npm install
python tools/serve.py          # http://127.0.0.1:8000/, straight from app/
npm test                       # solver, file and layout tests, about 5 s
python tools/build.py          # writes the single-file Open_Galvani.html
python tools/check-browser.py  # builds, then drives the built file in real browsers
```

The browser checks need `pip install playwright pillow pymupdf websockets` and
`python -m playwright install chromium firefox`. Name suites to run only those:
`python tools/check-browser.py workbench32-browser rack24`. Logs and screenshots go to `proof/`.

## Where things are

| Path | What it owns |
|---|---|
| `app/catalog.mjs` | Every module: sockets, settings, limits |
| `app/model.mjs`, `rack24.mjs` | The bench as plain data: edits, history, file format |
| `app/engine.mjs`, `physics/linear.mjs` | Bench to circuit equations to readings. No interface code |
| `app/board.mjs` | Faceplates, sockets, leads, pan and zoom |
| `app/main.mjs` | Joins the above; commands and shortcuts |
| `app/windows.css` | The shared look of every tool window |
| `app/ask.mjs`, `context-menu.mjs` | Questions and right-click menus |

Numbers in older file names (`menus24`, `sweep29`) are the version that introduced them. Name new files for what they do.

## Rules that keep it trustworthy

- A reading comes from the solver or shows why it is missing. Never draw a zero for "unknown".
- New physics needs a hand-checkable or ngspice reference in `tests/` before it gets a faceplate.
- Bench files from earlier 2.x and 3.x versions must keep opening. Add settings with defaults; don't rename stored keys.
- Use `ask()` for questions, not `confirm()`. A new tool window uses the title bar classes in `windows.css`.
- Every pointer action needs a keyboard route. Single-key shortcuts work only while the board has focus.
- No Festo or LabVolt artwork, logos, manuals, exercise text or file formats. See [the comparison](docs/reference/labvolt-comparison.md) for how it is discussed.
