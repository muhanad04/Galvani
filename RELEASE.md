# Galvani 3.1

- Modules follow the pointer between grid points. Connected leads move in the same frame. Free-bench placement still snaps when you let go.
- A canceled drag returns the module to its starting position and clears the bay highlight. The mouse release, not the last painted frame, determines the drop.
- Keyboard navigation keeps the selected menu row visible without scrolling the page. A menu closes if its anchor leaves the screen.

The solver and file formats are unchanged. The drag follows the browser's [Pointer Events](https://www.w3.org/TR/pointerevents3/) and [animation frame](https://html.spec.whatwg.org/multipage/imagebitmap-and-animations.html#animation-frames) APIs.

# Galvani 3.0

- Parameter sweep opens on the controls instead of an explanation. Setup errors appear where they can be corrected; saved and out-of-date results are distinguished beside the result.
- The bench, notebook, circuit drawing, and instrument screens use fewer repeated labels and instructions. Help carries the walkthroughs; the instruments keep units, useful fault messages, and file actions.
- This is a workbench revision, not a new circuit solver. Bench format remains version 2; the notebook and sweep file formats are unchanged. Valid files from 2.9 still open. Opening a bench leaves power off, and opening a notebook or experiment does not change the live circuit.

Open `Open_Galvani_3.0.html` directly, or use `Galvani-3.0-source.zip` to build from source. See the [README](README.md) for the first measurement and [interface notes](docs/Interface-language.md) for the editorial decisions.

# Galvani 2.9

- **Tools → Parameter sweep** runs independent what-if solves against the actual bench wiring without modifying the live circuit or turning it on. Change one setting, choose traces in compatible units, and read actual sample values using the cursor and table.
- Signed values stay signed. Unresolved samples keep their reasons and break the plotted trace; measured zero remains a number.
- The experiment can be exported as SVG for the plot, CSV for the data, and JSON containing the board, settings, source build, and original results. Saved experiments reopen for inspection, without a rerun or a bench change.
- The [first practical](docs/Sweep-practical-2.9.md) checks the 12–24 V three-phase delta against its exact 21–84 W power law. The 2.8 motor, notebook, and circuit export workflows remain available.

- Interface wording distinguishes the live bench, recorded readings and saved sweep results. Labels, messages and help say what happened and what to do next. See [Interface language](docs/Interface-language.md).

# Galvani 2.8

- Three-phase AC is now part of the patchboard. The source has three floating line terminals, an adjustable line-to-line RMS setpoint, and ABC/ACB phase order. Ordinary loads, meters and scopes use the same live wiring; a line short is identified by terminal pair.
- The built-in two-wattmeter exercises cover an unbalanced resistive delta and a lagging load with one negative reading. The dedicated induction-motor trainer remains a separate balanced-machine calculation.
- Circuit drawings identify the effective supply settings without inventing a neutral connector. New notebook captures record their producing build and measurement convention; old readings reopen unchanged.
- This is an ideal sinusoidal steady-state model. It does not model insulation, protection devices, nonlinear behavior, drive switching or the dynamics of an unbalanced motor.

The two-wattmeter exercises use the signed measurement convention described in [Tektronix’s three-phase measurement primer](https://download.tek.com/document/3-Phase_Motor_Drives_w_Oscilloscope_48W-73863-1.pdf#page=11).

# Galvani 2.7

- Dropdowns and disclosure controls use drawn chevrons, not Unicode glyphs. Selects keep native keyboard and touch behavior. Scientific notation and keyboard arrow hints are unchanged.
- The light industrial bench gives the rack, readings and equipment browser clearer visual priority. The 3 × 3 rack and free bench are still available.
- No changes to circuit models, numerical tolerances, bench or notebook format, or equipment artwork.

Select styling reference: [IBM Carbon Select](https://www.carbondesignsystem.com/building-blocks/core/components/select/specifications).

# Galvani 2.6

- **Keep a bench and its readings.** A recoverable local bench draft starts with power off. Save the bench for a portable copy. The separate measurement notebook keeps run identity, probe connections and setup snapshots, so two unrelated benches called “Lab 1” are not compared automatically. Save and reopen the notebook without replacing the live circuit. Use the XY plot to put one measured quantity against another; CSV is still available for spreadsheets.
- **Check the measurement, not just the shape of the graph.** The linear step solver controls numerical error and the scope distinguishes a valid zero reading from an unresolved measurement. Its limits remain those of a linear idealized model; it is not a general-purpose nonlinear simulator or calibration for physical equipment.
- **Draw the circuit you used.** Motor operating settings travel with the bench. Circuit exports identify when relevant measurement settings affect the model. Larger terminal diagrams start in a readable scrolling view with an explicit overview. Vector exports and multi-page printing remain separate from preview zoom.
- **Operate the board with a keyboard.** Delete follows the focused module or lead. Supply shorts receive a separate warning rather than looking like an ordinary unpowered bench.
- **Teach three-phase power.** The source includes three independently checkable two-wattmeter bench files, including a lagging load with a signed negative reading. See the [practical notes](docs/Three-phase-power-practical.md).

Open the portable HTML directly, with or without an internet connection. Existing Galvani 2.x bench files remain readable; newly saved motor settings are stored with the bench. See [the README](README.md) for build, model and compatibility details. Galvani is an independent simulator, not a LabVolt product.
