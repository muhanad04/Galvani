# Relay capture, motor and troubleshooting

Each exercise starts de-energized. Nothing here controls or certifies physical equipment.

## Relay release: compare two clamps

1. In **Load a bench**, choose **Relay clamp comparison**. The supply, coil and switch form a loop; scope A is across the switch. The transient exercise computes coil current internally, so leave the scope B jacks empty.
2. Switch on **Bench power** and open **Capture relay**. **Run both clamps** stores the 0.7 V diode and 24 V clamp captures together. For one capture at a time, select the clamp, then open the coil switch. In **Single shot**, arm it before opening.
3. Look at voltage and current around t = 0. In **Sample cursors**, choose a stored capture to check a point. Export CSV if you want the samples in SI units.

For the included 24 V, 240 Ω, 240 mH coil, the settled current is 100 mA and its time constant is 1 ms. The assumed electrical release threshold is 20 mA.

| Clamp | Time to 20 mA | Peak reverse coil voltage | Peak switch voltage |
| --- | ---: | ---: | ---: |
| 0.7 V | 1.502 ms | 0.7 V | 24.7 V |
| 24 V | 0.511 ms | 24 V | 48 V |

A higher ideal clamp voltage releases the current faster but increases switch voltage. The reported time is when current crosses a threshold, not when a physical contact moves. The model applies to this specific clamp topology, not arbitrary transients. It does not model contact bounce, a missing-clamp spike, wiring parasitics or device ratings. To build the circuit yourself, load **Unwired relay circuit**.

## Induction motor and dynamometer

1. Choose **Three-phase induction motor** and switch on **Bench power**. Open **Motor bench**, where supply settings, winding connection and dynamometer load are adjustable.
2. Remain at 400 V line-to-line, 50 Hz, four poles, wye and 8 N·m brake torque. Synchronous speed is 1,500 rpm; the calculated loaded speed is about **1,477 rpm**, at **4.43 A RMS** line current.
3. Change the brake torque and follow the operating point on the curve. Beyond breakdown torque, the model reports **no running equilibrium**, not an invented speed. Try delta at the same line voltage: each winding then receives the full 400 V instead of 230.94 V. Use the power and phase readings to distinguish line current from winding current. **Save curve CSV** records the full curve, settings, and the operating point when one exists.

**Unwired motor circuit** starts with the same two modules and no leads. Connect A to A, B to B and C to C, leave the patchboard in AC, and switch on power. The three leads enable the dedicated balanced model; arbitrary motor networks, switched starting transients, winding heating, unbalance, friction, core loss and saturation are not modeled. The default machine parameters are illustrative, not a physical motor's nameplate.

## Troubleshooting on the board

Open **Tools → Troubleshooting**. Choose an exercise and start in **Practice** for hints or **Challenge** to diagnose without hints. Use the real board and meters, record readings and add notes. Turn off **Bench power** before correcting the fault, then power on again and verify the reading. For the broken lead, disconnect the original cable and physically patch its two terminals again; picking the diagnosis alone does not replace it.

The included faults cover a broken divider lead, an open ammeter fuse and a meter on too low a range. Exercise sharing packages a known scenario, mode and optional instructions for local import; it does not include a user's answers or notes. Regular board saves keep the board state, not the planted fault or session log. Use **Export session notes** to keep observations for later.
