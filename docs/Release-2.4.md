# Galvani 2.4

This release adds a nine-bay equipment rack to the existing free bench. Both use the same components, wires and solver. Traditional File, Edit, View, Instruments, Tools and Help menus are available above the workbench. Four original illustrative equipment inserts are embedded in the offline app.

## Two checks you can repeat

1. Load **Commissioning rack · three instruments** and switch power on. With all load branches closed the instruments should read **22 V**, **35 mA**, **770 mW**. The 4.4 kΩ, 2.2 kΩ and 1.1 kΩ branches draw 5, 10 and 20 mA respectively. Open the 1.1 kΩ branch. Current drops to **15 mA** and power to **330 mW**. Move a connected module to a different compatible bay; the reading stays the same.
2. Load **RC low-pass filter**, power on and open **Instruments → Phasor analyzer**. Scope A is **5 V RMS at 0°**. Scope B is **3.536 V RMS at −45°**. In **Oscilloscope**, one cycle with the cursor at zero shows **7.071 V** on A. The phasors and scope derive from the same board readings.

## Reproduction

Open the supplied HTML offline. The app needs no packages or account. The source ZIP includes the identical HTML, the numerical tests and browser test scripts. See the README for the build commands. The archived production HTML uses a restrictive offline content policy; fonts and equipment art are embedded. No particular browser's generated downloads or PDF printouts need to match byte for byte.

- Source: `node --test`. Includes rack capacity, fit, saved layouts, undo, scope, phasors, numeric harmonics, FFT and the standalone synchroscope.
- Browser: `python tests/rack24.py Open_Galvani.html --chrome PATH` is the main inspection flow for the nine-bay bench. The feature scripts `menus24.py`, `spectrum24-browser.py`, `synchroscope24-browser.py` and `vector24-browser.py` provide additional checks. Inspect each script for its arguments. Earlier browser suites are historical regression fixtures; some assume a free-placement startup.
- The [reference comparison](LABVOLT.md) documents important differences; these are independent simulation tools, not a validated Festo hardware replacement.
