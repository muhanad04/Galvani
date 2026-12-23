# Step response and wiring inspection

**Load a bench → RC step · capacitor charging → Bench power → Step response → Run step response.** Channel A is the supply; channel B is the component under study. The camera, bench, parts and leads are the same as in any project. Select a part on the board and change its value to run a new experiment.

| Bench | What channel B measures | What you should see |
| --- | --- | --- |
| RC step · capacitor charging | Across 1 µF, in series with 1 kΩ | About 6.32 V at 1 ms and 9.93 V at 5 ms for a 10 V step. Doubling either R or C doubles the time constant. |
| RL step · current buildup | Across 100 Ω, in series with 100 mH | About 6.32 V at 1 ms, equivalent to 63.2 mA. Divide volts by 100 Ω to get amps. |
| RLC step · damped ringing | Across 1 µF, in series with 100 Ω and 10 mH | About 11.63 V at 0.363 ms before settling near 10 V. Raise R to 200 Ω (critical damping) and run again; the overshoot disappears. Pin the first trace as a reference, then use the same wiring and capture window to see both plots together. CSV contains the current trace only. |

## Capture conditions

The dedicated step analysis starts with zero capacitor voltage and zero inductor current. The first point, t=0, is just **before** the step. Later samples are calculated from the current circuit by backward Euler integration; the output sample spacing and solver step are distinct. Smaller solver steps reduce artificial numerical damping. Do not infer the timing of events shorter than the capture resolution. The live DC scope still shows the DC operating point, not this capture.

Use one ideal DC source, one scope with at least one separately wired differential input, R/C/L parts, and optional common reference and open or closed switches. Switch positions are fixed across the capture. No time-varying switch schedules, semiconductor models, arbitrary sources, nonzero initial energy, or motor transients are implied. Direct capacitor paths across an ideal voltage step can require an unsupported impulse; include a physical series resistance. No voltage is fabricated for scope channels without a usable common circuit reference.

## Wiring inspector

Use **Tools → Wiring inspector**. A net is a group of jacks tied together by ideal leads, a closed contact, or a shared reference. A resistor, inductor, capacitor or meter is not a direct wire. Type a jack or lead ID to find its group. Selecting a result simply locates and focuses its terminal back on the board; it does not add a patch. Open or closed contacts reflect their actual board positions.

The inspector reads visible patch connections. It is not a continuity measurement and does not expose concealed training faults. A cable with an internal break can look connected in Challenge mode until you test it.

## References and comparison

- [MIT OpenCourseWare: first-order RC and second-order LRC lab](https://ocw.mit.edu/courses/2-003-modeling-dynamics-and-control-i-spring-2005/pages/labs/lab_5/).
- [ngspice transient analysis](https://nmg.gitlab.io/ngspice-manual/analysesandoutputcontrol_batchmode/analyses/tran_transientanalysis.html). The optional independent reference deck checks RC, RL and RLC using the same idealized components and a finite 1 ns rise to approximate the step.
- The [2.2 lab notes](relay-motor-troubleshooting.md) explain the relay protection, balanced motor and troubleshooting models, which remain available.
