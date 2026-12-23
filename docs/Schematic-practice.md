# Reading and checking a Galvani drawing

The rack answers *where did I plug this lead?* A circuit drawing answers *which terminals share a conductor, and which device separates two conductors?* A useful drawing survives a change in rack position. It is not a photograph, a PCB layout, a wiring harness, or a manufacturer's internal circuit.

## What the marks mean

- **Net.** Jacks joined by patch leads form a net. Short wire segments ending in the same net label are a way to show that connection without routing a long line across the sheet. The layout must not invent a connection because two symbols sit close together.
- **Branch versus crossing.** A filled dot marks a joined branch. An undotted wire crossing is not a connection. Keep a visibly free terminal distinct from a crossed wire. An intentionally unused pin is a different engineering assertion: KiCad's no-connect flag means the designer meant to leave it unused; a student who has not yet patched a jack has not made that assertion. [KiCad Schematic Editor, “Connections,” “Labels” and “No-connection flags”](https://docs.kicad.org/10.0/en/eeschema/eeschema.html#connections)
- **Identity and polarity.** Trace the real module ID and pin labels rather than its rack address or front-panel coordinates. A voltmeter measures between two pins. A wattmeter's current and voltage pairs are distinct. Do not silently short the two negative scope inputs. KiCad likewise groups symbol pins by function rather than package geometry. [KiCad Library Conventions, S4.2](https://klc.kicad.org/symbol/s4/s4.2/)
- **Value versus reading.** A resistor label describes the part setting. A source marked 5 V RMS is not a 5 V peak wave. Neither label is a fresh meter observation. Write values as, for example, 1 kΩ, 1 µF and 5 V; the prefix attaches to the unit, not to the number. [NIST, Writing with SI Units](https://www.nist.gov/pml/owm/writing-si-metric-system-units)

## What informed the layout

[*SPAR: A Schematic Place and Route System* (1993)](https://doi.org/10.1109/43.238032) evaluates layout as a reading task: the reader should recognize a circuit's functional sections and follow connections. [Hsu and Lin (2022)](https://doi.org/10.1109/MLCAD55463.2022.9900093) study analog building blocks, wire bends and crossings. The connection to Galvani is a design choice, not a benchmark comparison: preserve connectivity first, favor a recognizable source-to-load arrangement where possible, and prefer explicit labels to an ambiguous knot of wires. Neither paper validates this simulator.

## Graphics for a report

Use SVG as editable line art, or compile the exported TeX with [CircuiTikZ](https://ctan.org/pkg/circuitikz) when the report is prepared in LaTeX. The latter is source, not a SPICE deck: the branch strokes and labels can be edited without redrawing the rack. To include a compiled figure, load `graphicx`. For a full-width lab report, use `\includegraphics[width=\textwidth]{circuit.pdf}`; use a `figure*` environment for a full-width figure in a two-column paper. The [IEEE Author Center](https://journals.ieeeauthorcenter.ieee.org/create-your-ieee-journal-article/create-graphics-for-your-article/resolution-and-size/) lists PDF among its vector formats and quotes a one-column width of 88.9 mm. As a scale check, the full divider sheet’s small node labels are about 3.6 points at 88.9 mm, but 7.2 points at 180 mm. A wide multi-module bench can need more space: split it into two annotated figures or place the full drawing on a landscape page. For a single column, enlarge the labels and tighten the layout in the editable file rather than shrinking the whole worksheet. Check the final PDF at its intended print size; individual journals set their own requirements.

## One bench you can verify by hand

Load **Voltage divider**: 12 V source, two 1 kΩ resistors and an ideal voltmeter. Ignore the choice of net names and inspect *membership*:

| Conductor | Pin addresses |
|---|---|
| Supply | V1.p, R1.a |
| Midpoint | R1.b, R2.a, VM1.p |
| Return | R2.b, VM1.n, GND1.g, V1.n |

Six patch leads form these three conductor groups. The polarity of VM1 matters: switching its leads preserves the resistor network but reverses the measured voltage. The normal reading with power on is **+6 V**; changing only R2 to 2 kΩ makes it **+8 V**. Change rack position and neither the topology nor that voltage should change. Remove only the lead to VM1.p and that terminal is now unpatched; the remaining midpoint still joins R1.b and R2.a. An export should still report the missing lead accurately when the bench power is off.

## Reproducible motor and probe settings (2.6)

On the dedicated motor bench, the drawing and the curve CSV use the same
configured supply, winding connection, and operating-point settings. Save the
bench to preserve those settings. Reopen it with power off; inspect the
settings in Motor and dynamometer, then switch on explicitly to reproduce the
readings. An older bench without the settings starts with the motor defaults.
A circuit drawing records setup, not an assertion that the switch is on.

Secondary voltmeters are listed by their terminal connections and their input
model (ideal or a finite resistance). On a routed bench, up to four entirely
unpatched spares are listed separately below the main circuit. Their open
terminals are still distinct in the underlying net schedule.

