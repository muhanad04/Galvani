# Validation: step response

The capture reads the patchboard, not the fixture name. Exported data from independently constructed boards were compared with closed-form equations and ngspice 39:

| Test | Galvani | ngspice |
| --- | ---: | ---: |
| RC, 1 kΩ / 1 µF, 10 V at 1 ms | 6.31977 V | 6.32120 V |
| RL, 100 Ω / 100 mH, 10 V across R at 1 ms | 6.31977 V | 6.32120 V |
| RLC, 40 Ω / 10 mH / 1 µF, 10 V across C at 0.32 ms | 15.23978 V | 15.26610 V |

Galvani uses backward Euler with 16 integration substeps per displayed sample in the UI. Discretization explains the small difference and adds some numerical damping. The first point is the zero-energy state before the source step. Deliberately undefined inputs, direct capacitive impulse paths and floating differential measurements are not reported as valid waveforms. Workbench default RLC uses 100 Ω; the 40 Ω comparison above is a separate test.

The table records the 2.3 solver. Since 2.6 the step tool uses the adaptive method described in [step accuracy](step-accuracy.md).

## Reproduce

- `npm test`: timing and waveform properties, and topology.
- `python tests/step-ngspice.py --ngspice PATH`: separate circuit decks with a 1 ns supply rise.
