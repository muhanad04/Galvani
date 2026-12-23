# Parameter sweep: predict first, then run the circuit

**Question:** Does a three-wire delta load take twice or four times as much active power when the supply voltage doubles?

### 1. Change only the supply voltage

Load **Unbalanced three-phase delta**. Keep **AC, 50 Hz, ABC order** and the same leads, meters and branch resistances: A–B = 12 Ω, B–C = 24 Ω, C–A = 48 Ω. The source starts at 24 V line-to-line RMS; that is not phase-to-neutral voltage. Check that there are only two wattmeters. Choose **Tools → Parameter sweep…** and enter:

- **Parameter:** PS1 · Line-to-line RMS voltage
- **Start / Stop:** 12 / 24 V
- **Points / Spacing:** 7 / Linear (12, 14, 16, 18, 20, 22, 24 V)
- **Traces:** WM1 signed active power, WM2 signed active power, and **Signed sum: WM1 + WM2**.

Select **Run sweep**. In the sample table or cursor, check:

| Line-to-line RMS | WM1 | WM2 | Total |
|---:|---:|---:|---:|
| 12 V | 9 W | 12 W | 21 W |
| 18 V | 20.25 W | 27 W | 47.25 W |
| 24 V | 36 W | 48 W | 84 W |

Each delta branch has the full line-to-line voltage across it. The independent prediction is **P = V²(1/12 + 1/24 + 1/48) = 7V²/48**. Doubling voltage quadruples power, and dividing each measured sum by V² should give the same 7/48 W/V². The sweep varies one parameter on a copy; the live supply is still set to 24 V. If the live bench was off, the sweep does not switch it on.

### 2. A negative reading can be right

Load **Three-phase star at low power factor**. Keep 24 V RMS line-to-line, ABC order and each phase at 12 Ω in series with 76.394 mH. Sweep **AC frequency**, 25–75 Hz, **3 linear points**, with the same three wattmeter traces. From the first to the last point, WM2 goes from +5.072 W to −1.757 W; at 50 Hz the two readings are +10.343 and −0.743 W, for **9.6 W total**.

The voltage and current at one meter are more than 90° apart at the high-frequency points. The negative value must remain a point below zero and count with its sign. It is not missing data or evidence that the passive load supplies power. The sum is offered only with exactly two mounted wattmeters. It is the signed arithmetic sum, not a guarantee the board is wired as this three-wire method. If either meter is unresolved the sum is also unresolved, not a one-meter result.

### 3. Distinguish an unresolved probe from a zero

Load **RC low-pass filter** with its 1 kΩ resistor, 1 µF capacitor and 5 V RMS input. Sweep **AC frequency**, 80–320 Hz, **3 logarithmic points**, with scope channels A and B as traces. The sample frequencies are 80, 160 and 320 Hz; A remains 5 V RMS. B should read about 4.467, 3.526 and 2.227 V RMS. Check the amplitude independently using 5 / √(1 + (2πfRC)²).

Close the sweep and switch off the bench. Remove just the patch lead from the capacitor input node to OSC1 **B+**. Leave A and B− patched. Repeat: A still resolves, B does not. B has no measured points, and the CSV value for each B sample is blank with a status/reason. Do not turn the blanks into zeros. To see the contrast, put B+ on the same reference node already used by B− and repeat. With both probes confirmed on the same node, B reads a genuine 0 V and has valid points at zero. The chart draws guides only between neighboring valid values; a gap is not bridged.

### What to keep

A worked delta result is included as [CSV](../../examples/parameter-sweep/delta-power.csv), [plotted SVG](../../examples/parameter-sweep/delta-power.svg) and [experiment JSON](../../examples/parameter-sweep/delta-power.galvani-sweep.json). The reference checker accepts both its 13-point delta grid and the 7-point delta grid used above.

- **Download CSV** for numeric analysis: it records SI values, units, per-trace statuses and producing build. **Download SVG** for a figure of the sampled result. It is a plot, not the physical net drawing from **File → Export circuit drawing**. The lines between markers guide the eye; values were solved only at markers.
- **Download experiment JSON** to keep the sweep parameter, trace definitions, circuit snapshot, spacing and observations together. Use **Open experiment…** in the sweep dialog to view that saved result without changing or energizing the live bench. The archive describes the producing build; it is not a signed grading record. **Tools → Data table** remains a separate notebook for readings you capture on the live board; the sweep does not add artificial captures there.
- Compare an unrounded export to the reference, not the digits on a small meter. For the exercises above, `python3 examples/sweep-practical-reference.py delta --check sweep.csv` (or use `star` / `scope` / `scope-gap`) checks the named traces and expected point grids. Running it without `--check` prints the reference CSV. Its numeric comparison tolerance is a test of the ideal solver, **not** uncertainty in a real instrument.

Each point is a fresh DC operating point or steady-state AC solve, not elapsed time, a recorded hardware signal, or a randomized measurement. [ngspice's manual, §13.8.8](https://ngspice.sourceforge.io/docs/ngspice-44-manual.pdf#page=449) shows the same basic idea using a loop that changes a device parameter and reruns the analysis; [its AC analysis documentation](https://nmg.gitlab.io/ngspice-manual/interactiveinterpreter/commands/ac__performanac%2Csmall-signalfrequencyresponseanalysis.html) discusses the frequency-domain case. These are background references, not evidence that Galvani imports ngspice circuits or models nonlinear equipment. In a real lab, tolerances, repeatability and calibration matter independently of the unit or number of displayed digits. See [NIST TN 1297, §2](https://www.nist.gov/pml/nist-technical-note-1297/nist-tn-1297-2-classification-components-uncertainty).

**Next release priority:** compare a new run against a pinned reference without copying cells into a spreadsheet. Start with one saved simulation or independent reference CSV on the same parameter, units, and sample grid. Mark incompatible grids or missing pairs instead of interpolating. Display the signed difference per matched point and keep both sources visibly distinct. Acceptance: compare the 12–24 V delta sweep with the reference CSV, then alter RAB and rerun; the 24 V point shows 60 W versus 84 W (−24 W), and missing points are excluded with a reason. Report differences, not confidence intervals or calibration.
