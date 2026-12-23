# Three-phase delta: power versus voltage

This sweep uses the built-in delta bench at 50 Hz. It changes line-to-line RMS voltage from 12 to 24 V in 1 V steps and leaves the 12 Ω, 24 Ω and 48 Ω resistors unchanged. The two wattmeter readings add to 21 W at 12 V and 84 W at 24 V.

- `delta-power.galvani-sweep.json`: original inputs, powered-off circuit snapshot, producing version and all 13×3 results.
- `delta-power.csv`: the same samples as three rows per voltage, in volts and watts.
- `delta-power.svg`: a vector figure showing the three traces.

Use **Tools → Parameter sweep → Open experiment…** to view the saved result. It does not rerun the sweep or open its circuit on the bench.

From the source directory, check the data independently:

```sh
python3 examples/sweep-practical-reference.py delta --check examples/parameter-sweep/delta-power.csv
```

See [the practical](../../docs/guide/parameter-sweep.md) for the calculation and missing-reading exercise. The CSV contains simulated readings, not hardware measurements.
