# Galvani and LVSIM-EMS

The reference is Festo Didactic’s **LVSIM-EMS** electromechanical trainer, not the PLC or pneumatics products. Galvani is independent. Its file format, faceplates, code, numerical models and exercises are its own. Similar controls are not evidence that readings or courseware are interchangeable.

## What to look for

| Workflow | Reference behavior | Meaning for Galvani |
|---|---|---|
| Rack | Three columns. The pictured upper and lower rows accept full-height modules; the middle row is half height. Festo specifies six full and three half modules, or fifteen halves. [Rack drawing, p. 18](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=18) | 2.4 provides six full-height bays and three half-height bays; each holds one compatible Galvani module. Festo’s fifteen-half subdivision is not implemented. Switch to free placement for a larger bench. |
| Install and relocate | Equipment comes from a left-hand catalogue. Moving an installed module leaves its electrical leads connected; deleting the module removes those leads. [Module operations, p. 15](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=15) | Galvani’s rack fit, module swaps, lead identity and electrical results are covered by regression tests. Native rack files retain bay assignments; original free-layout 2.x files keep all equipment. |
| Patch and inspect | Connections are made at terminals. Escape cancels an unfinished connection. Leads can be rerouted; a node command identifies electrically common wires. [Connections, pp. 16–17](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=16) | Terminal-to-terminal patching, related-lead visibility and the physical-net inspector have different jobs. A visual selection is not a continuity measurement. |
| Find commands | The reference groups operations in File, Edit, View, Instruments, Tools and Help. Data Table belongs under Tools; instrumentation is distinct from project creation, history and view scaling. [Main menus, pp. 10–13](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=10) | All six groups are implemented. Tools opens the capture table; File offers a printable worksheet with the actual setup and patch schedule. Native Galvani JSON is not a Festo setup or legacy DAI file. |
| Observe and record | Metering, two handheld meters, a scope, phasor and harmonic analyzers, a synchroscope and a four-quadrant controller serve distinct tasks. A data table records samples and supplies graph data. [Instruments, p. 12](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=12) · [Data Table, p. 88](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=88) | Galvani offers voltage/current/power measurements, two-channel scope, relative AC phasor display, model-based spectrum analyzer, an isolated synchroscope, frequency sweep, and measurements/CSV. These are not model-for-model copies of the reference hardware. |
| Mechanical and electrical protection | Some panels open to expose pulleys and breakers. Adjacent compatible modules can be coupled by a belt; a short circuit may trip a simulated breaker. [Belt workflow, p. 16](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=16) · [Product data sheet, p. 3](https://labvolt.festo.com/Website/downloads/datasheet_593356%2898-8970%29_en.pdf#page=3) | A board-level short warning or a supplied blown-fuse exercise is not a calibrated trip curve. A preset motor/dyno load is not a general mechanical shaft network. |
| Exercises and coverage | The vendor identifies limitations by exercise, including saturation and hardware I/O omissions. [Festo’s compatibility notes](https://lvsim.labvolt.com/Manuals.html) | Galvani’s editable benches and offline diagnostics are original. Neither Festo courseware equivalence nor physical-hardware calibration is asserted. |

## Galvani-specific teaching decisions

- Keep both the rack and the free-layout workbench. The rack teaches physical arrangement. Older free-layout projects open in their original layout; if they need more than nine bays or more than six full-height modules, keep them there.
- Change the simulated voltmeter from ideal to 10 MΩ and measure how the meter itself loads the circuit. Use the same two terminals; do not substitute a scripted answer.
- Diagnose an invisible broken lead, a meter fuse, or a range error in Practice or Challenge. The wiring inspector describes the visible patches, not the hidden fault. That separation is deliberate.
- Pin a step response and change the actual RLC circuit; compare the measured damping. The zero-energy solver and its [ngspice comparisons](validation-step.md) are inspectable and can be rerun.
- Run the self-contained HTML offline, save plain Galvani project data and export measured samples for independent checks. These are design choices this project makes, not claims that no other product offers them.

## Functional boundaries

- The [spectrum analyzer](../guide/spectrum-analyzer.md) can calculate band-limited stimulus harmonics through a single-source linear circuit, or show a finite-record FFT of a DC step trace. A linear circuit does not create nonlinear harmonics merely because the display is labeled “spectrum.” Its measurement definitions and denominators are documented.
- In the [synchroscope station](../guide/synchroscope.md), changing frequency offset rotates the needle; reversing phase order leaves phase A aligned while B and C disagree. These two ideal sources are isolated from the rack. There is no three-phase breaker closing simulation or generator synchronization between arbitrary connected modules.
- Galvani does not provide the full Festo catalogue, commercial courseware, hardware interfaces, drag-installed timing belts, arbitrary rotating-machine dynamics, programmable DACI channels, a complete four-quadrant drive, a full programmable phasor instrument, or proprietary file import. The AC phasor display uses calculated single-frequency voltages and currents rather than physical DACI inputs.

## Where to test the difference

Start with the voltage divider. With power on, 12 V and two 1 kΩ series resistors should give 6 V across the lower resistor. Move that resistor without unplugging it; a mechanical move should leave the value at 6 V. Change the lower resistor to 2 kΩ; the expected reading becomes 8 V. Project editing, electrical modeling and meter reporting must agree on this same experiment.

The [public equipment list](https://lvsim.labvolt.com/) and the official manual, including its rack illustration, were checked. This comparison does not claim an exhaustive, hands-on audit of every licensed reference instrument.
