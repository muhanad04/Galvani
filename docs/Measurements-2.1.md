# Measurements in Galvani 2.1

## What changed

The board is still the workspace. The top readout shows up to three live results. Focus leads is a visual filter, not a change to the netlist. The Measure dropdown takes you to live instruments, sweep, or capture without leaving the current circuit. DC does not show an inapplicable frequency control. Ctrl + wheel over the board zooms toward the pointer. Dragging empty space pans; socket clicks, module moves, fit and ordinary touch scrolling remain distinct.

## Circuit checks

- **Loaded voltmeter.** A connected meter with finite input acts as a resistor across its own terminals. In the 10 V, 1 MΩ / 1 MΩ preset, 1 MΩ in parallel with 10 MΩ gives 10/11 MΩ on the lower leg. The measured voltage is therefore 100/21 V (4.761905 V), versus 5 V with an ideal input. No unintended shunt is inserted when a lead is missing. This is a resistance-only model, not a complete commercial meter or probe.
- **Steady-state sweep.** At each of 61 log-spaced frequencies the existing wired circuit is solved anew. B/A is the ratio of the two differential scope voltages: 20 log10(|B|/|A|) and angle(B) minus angle(A), in principal degrees from −180° to 180°. The live frequency is not changed. At the 1 kΩ / 1 µF RC filter’s cutoff, 1/(2πRC) = 159.154943 Hz, the outcome is approximately −3.0103 dB and −45°. A zero input makes the ratio undefined; a true zero output gives −∞ dB and undefined phase. These cases are flagged in CSV, not drawn as zero dB.
- **Wattmeter.** Its current coil and voltage inputs are separate ideal branches. Both currents and voltages are interpreted by the marked terminals. In AC, complex power is the voltage phasor times conjugate current, divided by two because the solver uses peak phasors. The rail shows active power P in W, reactive power Q in var (positive for lagging current), apparent power S in VA, and signed P/S. Power factor is undefined when S is zero. An unpatched or unresolved reading is not zero.
- **Capture.** The log compares the last two matching readings (same bench label, instrument/channel, mode, units, and frequency). Ideal and loaded input readings can be compared; a different AC frequency does not produce a delta. The optional trend uses capture numbers, not elapsed time, and leaves gaps for nonmatching captures. CSV stores DC values, AC RMS magnitudes, power, units, frequency, optional phase, and meter input resistance as distinct fields. A disconnected instrument is not captured as a zero.

For background, see Tektronix’s [probe-loading primer](https://www.tek.com/en/documents/whitepaper/abcs-probes-primer) and the ngspice manual’s [AC frequency-response reference](https://nmg.gitlab.io/ngspice-manual/interactiveinterpreter/commands/ac__performanac%2Csmall-signalfrequencyresponseanalysis.html). Galvani is not ngspice and does not perform nonlinear operating-point linearization.

## What to build next

1. **Check power balance across the circuit.** Extend the wattmeter experiments with an optional report of active and reactive power delivered and absorbed by each branch. Check that the totals agree without using a separate mode.
2. **Add a real transient solver, not an animated AC trace.** Start with linear RC/RL/RLC bench topology, explicit initial conditions and repeatable switch events. Verify against closed forms and an independent SPICE solver over several step sizes before showing it as a general time trace.
3. **Make instrument limits visible when they matter.** Finite input capacitance and ammeter burden would make the ideal-versus-instrument comparison more useful. They should be opt-in, with reference measurements and their units shown at the device.
4. **Keep teaching material out of the main workspace.** Add exercises as editable board files with expected bands, a falsifiable task and an optional hint. Do not add lab tabs or a second instrument panel just to grow the catalogue.
