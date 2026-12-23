# Reproduce the workbench checks

The release review tested a circuit built from an empty board, not just the supplied presets. `tests/e2e.py` interacts with the page's actual native controls. It does not inject fixture state or read private solver results. The file import failure case intentionally uploads invalid JSON. All work and screenshots stay local.

## Run

1. Install Python 3.9+, Playwright for Python, and its Chromium browser (or use an existing compatible Chromium executable).
2. From the repository root, run:

   ```sh
   python tests/e2e.py Open_Galvani.html --screenshots /tmp/galvani-review
   ```

   Omit `--screenshots` if screenshots are not needed. Use `--chrome "/path/to/chromium"` for a browser installed elsewhere. For the development source instead, omit `Open_Galvani.html`. Browser QA packages are optional, not dependencies of the workbench.

## Observed results

52/52 Chromium behavioral assertions passed on the reviewed release: native drag and both click-placement methods; building a circuit from an empty board; patching, moving and deleting connected equipment; editing a property; current conservation, RC phase and resonance; checking actual traces; eight real front-panel load-switch configurations; saving and reopening a project by its native download/file chooser; traceable wire deletion; 320/390-pixel touch and keyboard operation; no external HTTP(S) requests or browser errors.

| Observation from the live bench | Reading or behavior |
|---|---|
| Four-part, five-lead board wired from empty | 12 V |
| Divider: 1 kΩ / 1 kΩ, then 1 kΩ / 2 kΩ | 6 V, then 8 V |
| Parallel branch currents at 12 V | 18 mA = 12 mA + 6 mA |
| RC cutoff, physical scope + rail | 5.000 and 3.536 V RMS; displayed miniature B/A amplitude ratio ≈0.707, B lagged ⅛ cycle |
| Remove B's connection; then switch off | Only A remains, then neither channel draws a trace |
| Series resonance | 50 mA RMS, displayed phase 0° |
| 22 V switched-load fixture | Eight switch combinations, 0/5/10/15/20/25/30/35 mA; supply stays at 22 V |
| Invalid file selected over a live project | Error shown; project and valid measurement preserved |

A separate **Firefox 162.0.1** check opened the single HTML from an otherwise empty directory. Basic DC and RC readouts, the two scope-face paths, keyboard nudging, and document width at 320 and 390 px passed. This was a smoke test, not a duplicate of the entire Chromium suite. Local axe checks on the divider, powered RC and selected scope found no reported WCAG 2/2.1 A/AA violations in these states. This is not an accessibility certification. Touch testing was browser emulation, not an iPhone or Android hardware test.

The scored review history is in [Review-2.0.md](Review-2.0.md). These results say what this version did in the tested scenarios; they do not imply calibration against physical apparatus, or parity with the complete LabVolt catalog.
