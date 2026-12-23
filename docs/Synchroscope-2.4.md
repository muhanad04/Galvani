# Synchroscope station

Open **Instruments → Synchroscope**. This is an isolated teaching station with two ideal, balanced, three-phase sources. It is not wired to the rack. It does not connect the sources, operate a breaker or decide whether real generators can be paralleled.

1. Leave the reference at 50 Hz. The generator starts 0.20 Hz faster and phase A starts at −60°. **Step 100 ms** once: the needle advances 7.2° to −52.8°. With **Run clock**, one revolution takes five seconds. **Hold clock** freezes time; holding is the default.
2. Choose **Align phase A** with the clock held. Set frequency offset to 0 Hz. With both sources at the same voltage and phase order ABC, the three corresponding terminal voltages read 0 V.
3. Change the generator’s phase order to ACB. Its A-phase needle still reads 0°, but the B and C differences now read approximately 207.8 V. A stationary pointer at twelve o’clock does **not**, by itself, prove equal three-phase sets.
4. Restore ABC and set generator voltage to 90%. All three differences are 12 V with angles aligned. At 0% voltage the generator has no measurable phase, so the needle disappears.

The reference is 120 V RMS phase-to-neutral. Generator voltage is a percentage of it. The signed phase angle evolves as 360 × (generator Hz − reference Hz) × elapsed seconds; positive slip advances clockwise. Each terminal difference is the magnitude of its phase-to-neutral RMS phasor difference. For nonzero slip these values are **instantaneous phasor-envelope magnitudes**, not a meter integration of a long, two-frequency waveform. There is no machine inertia, current, mechanical shaft, neutral impedance, contactor, protection threshold or network transient. In particular the visual demonstration is not an operating procedure.

Reference for the instrument’s physical interpretation: [Festo Didactic, LVSIM-EMS Help, Synchroscope, pp. 79–80](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=79). Dial, simulated sources and teaching cases are original.
