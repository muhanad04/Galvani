# Galvani 2.1 release checks

The original board workflow remains covered by `tests/e2e.py`. New release checks are in `tests/extra21.py`. These drive the rendered controls in Chromium, use native downloads for both CSV formats, and do not inject a circuit or read hidden solver state. Python and Playwright are optional developer test tools, not dependencies of Galvani.

From the source directory, with Playwright and its Chromium installed:

```sh
python tests/e2e.py Open_Galvani.html
python tests/extra21.py Open_Galvani.html --screenshots /tmp/galvani-21-review
python tests/navigation_and_power.py Open_Galvani.html
```

Pass `--chrome /path/to/chromium` to either test to use an existing compatible executable. Both tests can also take a standalone copy outside the repository. The 2.1 suite explicitly blocks HTTP(S) page requests in the test browser.

The release passed 52 existing and 46 new Chromium assertions. Firefox 162.0.1 also opened a standalone copy offline and passed the divider, two scope channels, RC sweep, finite meter input and live capture smoke checks. Neither browser reported external requests or console errors in those runs.

| Scenario | Observed result |
|---|---|
| Lead focus on the divider | Four unrelated leads dimmed; all six leads, nine sockets, and 6 V measurement remained. A dimmed lead still received keyboard focus and opened its own inspector. |
| Voltmeter loading | 5 V ideal, 4.7619047619 V at 10 MΩ (displayed 4.762 V); live measurement log change −238.1 mV. Export retains both actual values and the finite-resistance value in ohms. |
| RC sweep at ~159.15494 Hz | 61 logarithmically spaced samples; cutoff at −3.01030 dB and −45°. The live scope still measures 5 V and 3.536 V RMS on its original timebase. Changing the capacitor marks the plot stale until the next run. |
| Measurement CSV | A real reverse-polarity wiring exported −12 V, followed separately by both identified RMS scope channels. Formula-like bench labels were escaped, and incompatible signal captures had no delta comparison. |
| 320/390 CSS pixels | Readings visible without scrolling in both powered DC and RC, tools initially collapsed, and expanded analysis without page-width overflow. |
| Accessibility spot check | axe reported no WCAG 2/2.1 A or AA issues for the powered divider or open sweep with a populated log. This is not a complete accessibility audit. |

Touch coverage uses browser emulation rather than physical devices. Capture comparisons match the previous capture by bench label and by compatible instrument/channel, units and signal settings. Use distinct bench names for separate experiments. The log is session-only unless exported. The release models ideal linear circuits in steady state, not hardware calibration, transients, mains failure, or all physical LabVolt equipment.

## Workbench navigation and power extension

The final navigation/power test additionally uses real keyboard, pointer and touch interactions to open the Measure dropdown, reach each panel, return focus on Escape and retain a single workbench. An RC capture trend keeps channels separate (B changes from 3.536 to 4.243 V RMS when the source changes from 5 to 6 V RMS). The editable 5 V RMS / 100 Ω power fixture reads 250 mW active, 0 var reactive, 250 mVA apparent and power factor 1. Its CSV stores P/Q/S/PF as separate records with SI units. Disconnecting a potential lead shows an open measurement rather than a false zero. Desktop Ctrl+wheel preserves the board position under the mouse away from real edges; a mouse drag on an empty area pans without changing the circuit.

A precise placement regression drags across the floating help while an inductor is armed. The board pans, keeps the item armed, and places nothing until the next deliberate click. Physical zoom is anchored at the cursor away from bounds; wheel gestures outside the canvas are not intercepted. Firefox 162.0.1 also checked the final width at 320 CSS pixels, including the controls in the top bar.
