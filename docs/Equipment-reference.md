# Bench equipment: what the model represents

Galvani is an original, ideal-circuit teaching bench. Its faceplates and leads are not renders of Festo products, and its electrical limits are not the ratings of physical equipment.

## From the physical lab to this screen

| Reference | What to retain | What not to imply |
| --- | --- | --- |
| [Festo LVSIM-EMS workstation and rack, pp. 15–18](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=15) | Physical modules have distinct boundaries. A student locates a particular terminal, plugs in a lead, and can move a connected module without losing its leads. Make the resting bench and active selection visually different. | Galvani is a free-placement board, not a mechanically constrained Festo rack. Do not render a slot or snap indicator if there is no slot or snap. |
| [Festo resistive and inductive panel views, pp. 25 and 32](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=25); [University of Alberta ECE332 lab equipment](https://sites.google.com/a/ualberta.ca/ece332---electrical-machines/lab-equipment/rlc-loads) | Side rails, dark recessed jacks and a printed circuit near them make a physical panel readable. A group of terminals belongs to a particular branch of the printed schematic. | On the physical 8311/8321/8331, multiple elements are switched in banks. Each Galvani R, L or C represents **one ideal two-terminal element**. No fake bank switches, terminal banks, metal-body earth bonding, tolerances, thermal ratings or discharge time claims. |
| [Festo connection lead set, model 8951-00](https://labvolt.festo.com/downloads/datasheet_581428%2850-8951-0%29_en.pdf#page=3); [Festo connection controls, pp. 16–17](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=16) | Flexible cord with a short rigid plug, visually distinct from a vacant socket. Multiple leads can share an electrical terminal. Track both ends while moving a module. Remove a single lead without dissolving the rest of its net. | This real lead set uses colors for lengths; a blue or red patch cord does not by itself identify a net's voltage. Galvani uses colors to help trace connections; its cables have ideal zero impedance, no length or physical current rating. |
| [Festo power supply and interface in the pictured workstation, p. 15](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=15) | Setpoint, power state and measured output are different things. Put each label beside the value or hardware it describes. A switch or knob should track the setting it purports to control. | Galvani sources are ideal single-output models, not 8821 power supplies. Its board scope is an ideal differential measuring instrument, not a copy of the physical acquisition interface. Circuit zero is a model reference, not proof of a safety earth. |
| [Festo supplied instrument overview, pp. 7–9](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=7) | V/A units next to readings; RMS stated for AC; identified channels on a shared scale. Negative DC sign matters. Preserve the distinction between zero, no measurement and an invalid circuit. | Single-frequency steady-state traces are reconstructed from measured phasors. They are not transient samples, noisy measurements or a general oscilloscope acquisition engine. |

leKit 2.1 informed three decisions: use its design guidance to borrow instrument grouping, not artwork; its craft guidance for keyboard-accessible sockets independent of their small painted bore; and its journey review to test the actual wire–power–read–disconnect sequence, not just a static panel image.

## Independent verification rubric

Score each item 0 (absent), 1 (partially verified), or 2 (verified in the tested view); total out of 10. Run a fresh pass after each consequential change, and keep the evidence alongside the score. A score describes these tasks only and is not a claim of full product parity.

1. **Trace a lead.** In a populated divider, follow both endpoints by eye. Select and remove just one of two leads sharing a jack. Undo and confirm that the same two terminals reconnect.
2. **Read a faceplate.** Distinguish AC/DC and R/L/C without color. Every socket drawn matches an available pin. Every control that looks operable has an effect, or is clearly printed. No decorative mA or voltage ratings.
3. **Read an instrument.** A 12 V source driving a symmetric divider displays 6 V at its midpoint. Reverse the DC meter leads to obtain −6 V. A connected zero reads 0 V; disconnected/off states never masquerade as zero.
4. **Compare traces.** In the RC cutoff preset, expected A = 5 V rms at 0°, B = 3.5355 V rms at −45°. With a common vertical scale B is 0.707 times the amplitude; its corresponding crossings occur one eighth-cycle later. Disconnect B only and ensure A remains visible.
5. **Operate the bench.** Move a connected module; cable plugs stay at the sockets throughout. Reach the same socket with the keyboard; a touch target should be larger than the pictured metal opening. Labels must remain legible or zoomable on a compact display.

### Initial findings for the visual pass

The implementation reviewed before the faceplate update rendered cables in a stack beneath all module bodies, a source knob with a fixed printed pointer, and a scope face expecting a nonexistent samples array. The engine was directly evaluated with the powered RC fixture: it returned the two expected RMS amplitudes and phases. Those end-to-end checks matter more than extra shading or a photorealistic second row of pretend connectors.

### Functional bank added during review

The **switched resistive load** is a separate, original two-terminal module with three real parallel branches. Unlike the continuously adjustable resistor, this module justifies three front-panel rockers. It is one network, not the three isolated banks of the Festo 8311. The implementation was independently evaluated for all eight combinations. At the fixture's 22 V, closing the 4.4, 2.2 and 1.1 kΩ branches adds 5, 10 and 20 mA respectively, so total current is 0–35 mA in 5 mA steps. The voltmeter remains at 22 V in each combination; an open bank still has source voltage across it.
