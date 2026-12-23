# Bench drafts and keyboard edits

If the browser allows storage, Galvani keeps one unsaved bench draft for this copy of the app. Recovery restores the layout, settings and patch leads with power off. It does not recover readings, instrument captures or undo history.

Use **File → Save bench** to keep a copy you can move or share. Save the measurement notebook separately if you need its readings.

**Discard draft** asks before returning to the bench as it was before the unsaved edits. Galvani also asks before another bench replaces unsaved work. Some browsers do not show a warning when you close a page. Moving or renaming the HTML may make the old draft unavailable. If draft storage is blocked, you can still save the bench as a file.

On the board, focus a module handle and use the arrow keys to move it. Enter or Space on two sockets patches a lead. Delete on a module handle removes that module; Delete or Backspace on a focused lead removes just the lead. On a socket, Delete and Backspace do neither. Ctrl+Z (Command+Z on Mac) restores the previous change. After an equipment deletion the empty bay is focused; after a lead deletion its starting socket is focused. Undo from the board moves focus back to the restored item.

When Galvani detects a supply short, the **Readings** bar names the supply and says what to check. Open **Tools → Wiring inspector** to locate the affected sockets.
