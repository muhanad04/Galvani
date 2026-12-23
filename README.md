# Galvani 3.1

Offline electrical circuit simulator. Place modules on the bench, patch their sockets together, and read the instruments.

## First measurement

Open **Open_Galvani_3.1.html** in a desktop browser. It runs without internet access or installation.

1. Turn on **Bench power**. The opening circuit has a 12 V supply and two 1 kΩ resistors. VM1 reads **6 V** across R2.
2. Select R2, change its resistance to **2000 Ω**, and press Enter. VM1 reads **8 V**, as predicted by 12 × 2000 / (1000 + 2000).
3. Use **Undo** to restore R2 or **File → Save bench** to keep the circuit.

## Bench controls

- Choose a circuit under **Load a bench**, or start an empty bench with **New**. Place parts from **Equipment** or select an empty bay. Select two sockets to patch them; press Escape to cancel the first socket.
- Patch a voltmeter across two terminals. Put an ammeter in series, not across the supply. Select a module to see or change its settings.
- Drag empty board space to pan, or use Ctrl + wheel over the board to zoom toward the pointer. **Fit modules in view** recenters the circuit.
- The **3 × 3 rack** takes half-height modules in row B; rows A and C also take full-height modules. Move a module by its header or move it with the arrow keys while its handle has focus. Switch to **Free bench** for unrestricted placement.

## Open, keep, and export

| What to keep | Where to find it |
|---|---|
| Editable circuit, settings, and patch leads | **File → Save bench** |
| Readings and the setups they came from | **Tools → Data table → Save notebook** |
| A sweep's circuit, settings, and solved points | **Tools → Parameter sweep → Download experiment JSON** |
| A circuit figure for a report | **File → Export circuit drawing** |
| Sweep plot or samples for a report | **Download SVG** or **Download CSV** in Parameter sweep |

Open a bench from **File → Open bench**; it opens with power off. Open a notebook from Data table or a saved experiment from Parameter sweep; neither replaces or powers the live bench. Check that a download completed before closing the app or replacing the bench. A browser draft isn't a portable file. Bench format remains version 2; valid 2.9 bench, notebook, and experiment files still open. Galvani 0.x and LabVolt files are not supported.

## Practicals and reference

- [Parameter sweep](docs/Sweep-practical-2.9.md): vary the three-phase delta supply from 12 to 24 V RMS line-to-line. The sum of the two wattmeter readings goes from 21 to 84 W. Each sample solves a copy, leaving the live bench and its power setting unchanged. A missing reading is not zero.
- [Measurement notebook](docs/Measurement-notebook.md): record actual bench readings, compare compatible captures, and make an XY plot. Sweep samples are separate and do not appear in the notebook.
- [Circuit drawings](docs/Schematic-practice.md) and [CircuiTikZ export](docs/Circuitikz-export.md): check or edit a figure made from the actual patch leads. A drawing doesn't replace the editable bench file.
- [Three-phase power](docs/Three-phase-practicals-2.8.md): check the two-wattmeter method, including an example where one wattmeter reads negative.
- [Step response and wiring inspector](docs/Labs-2.3.md); [relay capture, motor and troubleshooting](docs/Labs-2.2.md); [spectrum analyzer](docs/spectrum24.md); [synchroscope](docs/Synchroscope-2.4.md).
- [Draft recovery and keyboard controls](docs/Bench-drafts-and-keyboard.md); [equipment references](docs/Equipment-reference.md).

## What the instruments report

DC readings are signed. AC voltage and current are RMS magnitudes; wattmeters report signed active power. The scope measures two differential voltages. Its AC waveforms are reconstructed from amplitude, phase, and frequency, not recorded samples. A missing reading cannot be used as a zero.

The main bench solves ideal DC or sinusoidal steady-state AC circuits. Step response starts a linear RLC circuit with zero stored energy and applies one ideal DC step. The separate relay and motor exercises use their own models. Galvani does not model arbitrary waveforms, nonlinear switching, induction-motor starting, or real component tolerances. It is not a LabVolt/Festo product or a substitute for calibrated equipment.

## Build and test

The source has no runtime packages. Use Python 3.9+ to serve the modules and Node 22+ for the tests.

```sh
python3 tools/serve.py       # http://127.0.0.1:8000/
node --test
```

To rebuild the portable app with the pinned esbuild dependency:

```sh
npm install
python3 tools/build.py
python3 tools/pack.py --verify
```

For an offline build, pass `--esbuild PATH` or set `ESBUILD` to an existing esbuild 0.25.12 binary. The build writes `Open_Galvani.html`. The packager stages the same HTML as `delivery/Open_Galvani_3.1.html` and writes `delivery/Galvani-3.1-source.zip`. Verification rebuilds the archive from a fresh extraction, checks byte equality, and runs the extracted tests.

Run the release checks against the packaged HTML with the browser executables installed on your machine:

```sh
python3 tools/check-release.py --esbuild PATH --chrome PATH --firefox PATH --proof ./review-3.1
```

Browser checks use Python Playwright, Pillow, PyMuPDF, and websockets. Add `--tex` to require a LaTeX export check with pdfLaTeX, standalone, and CircuiTikZ installed. Browser tests do not cover Safari or real mobile devices. On Windows, use `py -3` in place of `python3` if needed.

The project and included solver are [MIT licensed](LICENSE). The bundled IBM Plex fonts retain their SIL Open Font License notices in `app/assets/`. No LabVolt artwork, logos, or firmware is included.
