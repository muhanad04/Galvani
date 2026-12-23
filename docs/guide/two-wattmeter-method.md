# Three-phase power with two wattmeters

**Question:** Can two wattmeters measure the total active power of a three-wire load, even if one reading is negative?

Open each example via **File → Open bench**, inspect the connections with bench power off, and then switch on. Find P1 and P2 under **Measurements**. Record their signed readings, and predict what each sum should be before looking. All values are for simulation only.

| Example | Floating star load | P1 | P2 | Total active power |
|---|---|---:|---:|---:|
| [Balanced](../../examples/three-phase-power/balanced.galvani.json) | 120 Ω per phase | 60 W | 60 W | 120 W |
| [Unbalanced](../../examples/three-phase-power/unbalanced.galvani.json) | A = 60 Ω; B = C = 120 Ω | 90 W | 60 W | 150 W |
| [Inductive](../../examples/three-phase-power/inductive.galvani.json) | 120 Ω in series with 763.944 mH per phase | −1.856 W | 25.86 W | 24 W, allowing for rounding |

## Follow the patches

Three ordinary AC sources produce 69.282 V RMS phase-to-neutral at 50 Hz, with A at 0°, B at −120°, and C at +120°. Tying only the source negative terminals gives their common reference. There is no fourth wire joining that point to the centre of the star load. The line-to-line voltage is 120 V RMS.

P1 measures current in line A and voltage from A to B. P2 measures current in line C and voltage from C to B. Put the current terminals in series and the voltage terminals across the relevant lines. To test polarity, turn power off and swap either the two current leads or the two voltage leads on one wattmeter. Turn power on again: that meter alone changes sign. Restore the original polarity before using the signed sum.

## Check the result

If all three resistors are equal, the phase current is 69.282/120 ≈ 0.5774 A. The total is 3(69.282²/120) ≈ 120 W. For the inductive load, the 50 Hz reactance is 240 Ω per phase. Its current magnitude is 69.282/√(120² + 240²) A. Summing 3I²R gives 24 W. Either adding absolute readings or treating the negative reading as a failed measurement gives the wrong answer.

The three-wire proof works without assuming balance: iA + iB + iC = 0 at all times. It makes p = vA·iA + vB·iB + vC·iC equal to (vA − vB)·iA + (vC − vB)·iC. The meters report the average of those two terms. Do not extend this particular arrangement unchanged to a four-wire load where neutral carries current. Also do not interpret an individual wattmeter's displayed PF as the load's overall power factor: it uses the voltage and current actually patched to that meter.

This is a linear steady-state example, not a hardware calibration or a wiring guide for energized equipment. It uses ordinary phased AC sources and free placement; the dedicated induction-motor setup is separate. For a further university laboratory comparison, see the first experiment in [IIT (ISM) Dhanbad, Control and Measurements Lab Manual](https://people.iitism.ac.in/~download/lab%20manuals/electrical/UG_04_EEC273%20-%20Control%20and%20Measurements%20Lab%20Manual.pdf#page=25).
