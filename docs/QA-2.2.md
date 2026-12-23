# Galvani 2.2 verification

Open the single-file release from any folder. No CDN, sign-in, simulator service, or installed ngspice is required to use it. To reproduce the optional developer checks:

```sh
python tests/labs22.py Open_Galvani.html --screenshots /tmp/galvani-22-proof
python tests/relay-ngspice.py --ngspice ngspice
node --test
```

The browser script requires Python Playwright and Chromium. Pass `--chrome /path/to/chromium` when using a specific build. The optional independent SPICE script uses a native external ngspice binary and does not import Galvani's solver. Its 1 mΩ numerical switch/clamp transitions approximate the ideal components.

| 24 V / 240 Ω / 240 mH relay | 0.7 V clamp | 24 V clamp |
|---|---:|---:|
| Peak switch-node voltage relative to return, Galvani | 24.7000 V | 48.0000 V |
| Peak switch-node voltage relative to return, ngspice 39 | 24.7001 V | 48.0001 V |
| Reverse coil-terminal voltage, Galvani | −0.7000 V | −24.0000 V |
| Time to 20 mA after open, Galvani | 1.502055 ms | 0.510826 ms |
| Time to 20 mA after open, ngspice 39 | 1.502046 ms | 0.510823 ms |

For steady pretrigger current, `I0 = V/R = 100 mA`. The closing phase is outside the release capture. After opening, the idealized current follows `max(0, (I0 + Vclamp/R) exp(−tR/L) − Vclamp/R)`. The 20 mA threshold is only a modeled electrical crossing, not a measured relay contact delay. Switch stress relative to return and reverse voltage across the coil are different measurements. [TE Connectivity's application note](https://www.te.com/en/products/relays-and-contactors/electromechanical-relays/intersection/relay-coil-suppression-dc-relays.html) describes why physical relay behavior also depends on suppression topology and mechanical release.

The motor check physically wires the three phase leads. At 400 V line-to-line, 50 Hz, four poles and 4% slip, both winding arrangements give 1,440 rpm. An independent Python complex-impedance calculation gives approximately 6.407 A line current and 2,973.33 W developed shaft output in wye, and 19.222 A and 8,920.00 W in delta. These are illustrative parameters with no mechanical/core losses. The simulation does not model starting transients or unbalanced operation. See the app's linked MIT induction-machine notes for the circuit model.

The fault checks compare actual readings before and after the intervention: an internal open fuse yields 0 A and its replacement restores 12 mA; a voltage range set too low shows OL rather than numerical zero, and a correct range restores 6 V. The physical lead replacement exercise must not treat an unchanged flawed lead as a repair. Review checks also cover authored session notes and the downloadable exercise descriptor. No physical device or full LabVolt hardware calibration is implied by these checks.
