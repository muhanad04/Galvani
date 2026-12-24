<h1 align="center">Galvani</h1>

<p align="center">An electrical training bench in one HTML file. Mount modules, patch the leads, read the instruments.</p>

<p align="center">
  <a href="https://muhanad04.github.io/Galvani/"><b>Open Galvani</b></a> ·
  <a href="https://github.com/muhanad04/Galvani/releases/latest">Download for offline use</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="ROADMAP.md">Roadmap</a>
</p>

<p align="center">
  <a href="https://github.com/muhanad04/Galvani/actions/workflows/check.yml"><img src="https://github.com/muhanad04/Galvani/actions/workflows/check.yml/badge.svg" alt="Check status"></a>
</p>

![A three-phase supply feeding an unbalanced delta load, with two wattmeters reading 36 W and 48 W](docs/images/bench.webp)

Galvani simulates the kind of bench used in electrical machines and circuits courses: a rack of modules joined by patch leads. Readings are solved from the leads you actually connect, so a wrong connection gives a wrong reading, or a short, just as it would on the bench. It runs in the browser, needs no account, and sends nothing anywhere.

## First measurement

1. Turn on **Bench power**. The opening circuit is 12 V across two 1 kΩ resistors, and VM1 reads **6 V**.
2. Select R2, type `2k` as its resistance and press Enter. VM1 reads **8 V**, as 12 × 2000 / (1000 + 2000) predicts.
3. **File → Save bench** keeps the circuit as a file.

## What's on the bench

| Group | Included |
|---|---|
| **Sources** | DC, single-phase AC, three-phase AC with selectable phase order |
| **Elements** | Resistor, capacitor, inductor, transformer, switch, switched load bank, relay coil, induction motor, ground |
| **Meters** | Voltmeter with optional input resistance, ammeter, wattmeter (P, Q, S, power factor), two-channel oscilloscope |
| **Analysis** | Phasor and spectrum analyzers, frequency and parameter sweeps, step response, relay capture, synchroscope, motor dynamometer |
| **Learning** | 22 ready-made benches, hidden-fault troubleshooting, wiring inspector |
| **For the report** | Circuit drawings as SVG, PNG, PDF or CircuiTikZ; readings as CSV; a notebook that stores each reading with its circuit |

![Oscilloscope showing the input and output of an RC filter at its cutoff frequency](docs/images/scope.webp)

## Working quickly

Values can be typed as written on a schematic: `4.7k`, `4k7`, `220n`, `10 mH`. Right-click a module, lead or bay for its commands. **Help → Workbench guide** has the full list.

| Keys | Action |
|---|---|
| Ctrl + Enter | Bench power on or off |
| Ctrl + D | Duplicate the selected module |
| Ctrl + S / Ctrl + O | Save / open a bench |
| Ctrl + Z / Ctrl + Shift + Z | Undo / redo |
| Arrows, Delete | Move / remove the focused module |
| + / − / 0 | Zoom in / out / fit |

Every step works from the keyboard as well as the pointer.

## What it does and doesn't model

The bench solves ideal DC circuits and sinusoidal steady-state AC. DC readings are signed, AC readings are RMS, and a missing reading is never shown as zero. The step, relay and motor tools use their own models. Results are checked against closed-form solutions and, for the [transformer](docs/guide/transformers.md#checked-against), [step](docs/reference/validation-step.md) and [relay](docs/reference/validation-relay-motor.md) models, against ngspice.

Transformer saturation, nonlinear switching, component tolerances and motor starting are not modelled. Galvani teaches circuits. It is not a guide to wiring energised equipment.

## Build and test

Needs Node 22+ and Python 3.9+. The app has no runtime dependencies.

```sh
npm install
python tools/serve.py          # http://127.0.0.1:8000/
npm test
python tools/build.py          # writes Open_Galvani.html
python tools/check-browser.py  # drives the built file in Chromium and Firefox
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the code layout and rules.

## Licence

[MIT](LICENSE). IBM Plex is bundled under the [SIL Open Font License](app/assets/plex-OFL.txt).

Galvani is an independent project, not affiliated with or endorsed by Festo or LabVolt. It contains none of their artwork, courseware or file formats. [How the two compare](docs/reference/labvolt-comparison.md).
