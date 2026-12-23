# Three-phase power in a three-wire circuit

These examples use the actual three-phase supply, loads and four-terminal wattmeters. Load them from **Load a bench**, or open the corresponding board file. They always start with power off. Simulated readings are for instruction only.

## Predict the total power of an unbalanced delta

Open **Unbalanced three-phase delta** ([board file](../../examples/three-phase-28/unbalanced-delta.galvani.json)). The supply is set to 24 V RMS **between lines** at 50 Hz. The three loads are:

| Branch | Resistance | Expected branch power at 24 V |
|---|---:|---:|
| A to B | 12 Ω | 48 W |
| B to C | 24 Ω | 24 W |
| C to A | 48 Ω | 12 W |

1. Find the meter current terminals I+ and I−. Each interrupts its line: WM1 carries line A current and WM2 carries line B current. The voltage terminals run from A to C and B to C, respectively. VM1 checks the A-to-C voltage; it should read 24 V.
2. Predict total power as 48 + 24 + 12 = 84 W. Switch on. WM1 reads 36 W and WM2 reads 48 W. These are **not** branch readings: the A–B branch contributes half its power to each meter.
3. Change the A–B resistor to 24 Ω with bench power off. On the next run the total should fall to 60 W, with 24 W on WM1 and 36 W on WM2. Record both rows in **Tools → Data table**.

## Explain one negative wattmeter reading

Open **Three-phase star at low power factor** ([board file](../../examples/three-phase-28/low-pf-star.galvani.json)). Each line feeds 12 Ω and 76.394 mH in series. The three far ends meet at a floating star point. There is no fourth return wire; the supply has only A, B and C terminals.

1. At 50 Hz each inductor has 24 Ω of reactance. Each branch sees 24/√3 V and has impedance magnitude √(12² + 24²) Ω. Its current is about 0.5164 A. Use 3I²R for the expected total: 9.6 W.
2. Switch on in ABC sequence. WM1 reads about +10.34 W; WM2 about −0.7426 W. Use their **signed** sum, not the sum of their magnitudes. The load consumes 9.6 W: the negative meter reading comes from the angle between its line-to-line voltage and its line current, not from a load generating real power.
3. Switch off, select PS1 and reverse the phase sequence. The meters exchange readings for this balanced load; the signed total stays 9.6 W. A meter's own power-factor display relates its particular voltage and current; it is not the overall load PF. The balanced load PF here is 12/√(12² + 24²) ≈ 0.447 lagging.

## Why the sum works

In a three-wire circuit the instantaneous currents sum to zero: iA + iB + iC = 0. Substitute iC = −iA − iB into total instantaneous power vA·iA + vB·iB + vC·iC. The remaining terms are (vA − vC)·iA + (vB − vC)·iB, the two quantities that the wattmeters average. This proof does not require a balanced load. It does require that no fourth wire carry current.

You can compare the method with [IIT (ISM) Dhanbad's undergraduate Controls and Measurements lab](https://people.iitism.ac.in/~download/lab%20manuals/electrical/UG_04_EEC273%20-%20Control%20and%20Measurements%20Lab%20Manual.pdf#page=25). These Galvani examples are original and use ideal, linear steady-state models. They do not teach wiring on energized hardware or simulate protective devices.
