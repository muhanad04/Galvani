# Transformers

Five benches under **Load a bench → Transformers** cover the usual first lab. They use one 240 V : 120 V unit at 50 Hz. Each starts with power off.

H1 and X1 carry the dots: when H1 is positive with respect to H2, X1 is positive with respect to X2.

## Voltage ratio

VM1 reads **240 V** and VM2 **119.4 V**. The ratio is 2.01, not exactly 2, because the no-load current already drops a little voltage in the primary.

VM2 needs both of its leads on the secondary. Move one to the primary side and it reads nothing: the windings share flux, not a conductor, so there is no defined voltage between them.

## Polarity

H1 is joined to X1, and VM1 sits between H2 and X2. It reads **120.6 V**, the difference of the two windings. Swap the leads at X1 and X2 and it reads **359.4 V**, the sum. The first result shows that H1 and X1 have the same polarity.

## Open-circuit test

Rated voltage goes on the primary with the secondary open. WM1 reads **12.15 W** and AM1 **258 mA**. Almost all of the power is core loss, so

- core-loss resistance ≈ V² / P = 240² / 12.15 ≈ **4740 Ω**
- power factor = P / VI ≈ 0.196, so nearly all of the current magnetizes the core

Taking off the copper loss first, I²R₁ ≈ 0.27 W, gives 4850 Ω. Both are within about 1 % of the 4800 Ω setting.

## Short-circuit test

AM2 shorts the secondary, so the supply is only 11.5 V. That is enough for about rated current: AM1 reads **1.049 A** and WM1 **8.76 W**.

- equivalent resistance = P / I² ≈ **7.97 Ω**, against R₁ + a²R₂ = 4 + 4 × 1 = 8 Ω
- equivalent impedance = V / I ≈ 10.97 Ω, which leaves a reactance of about **7.54 Ω**

## Voltage regulation

S1 connects a 60 Ω load. VM1 reads **119.4 V** with S1 open and **115.5 V** with it closed:

regulation = (119.42 − 115.53) / 115.53 ≈ **3.4 %**

Replace the resistor with a 191 mH inductor and then a 53 µF capacitor. Both have about 60 Ω of reactance. The inductor lowers the voltage; the capacitor raises it above the no-load value.

## The model

The module is the exact equivalent circuit: a resistance and leakage reactance for each winding, and a core-loss resistance in parallel with the magnetizing reactance on the primary side. Select the module to change any of them. A turns ratio below 1 is a step-up unit.

The model is linear. It has no saturation, inrush, hysteresis loop or temperature rise, and no rating to exceed: 1000 V on this unit reads as if the core could carry it. On DC the windings are only their copper resistance and nothing reaches the secondary.

## Checked against

`python tests/transformer-ngspice.py --ngspice PATH` compares six circuits with ngspice: open, resistive, inductive, capacitive, shorted, and a 400 Hz step-up unit. Voltages and both currents agree to better than one part in a million. The unit tests repeat the calculations above and check that power in equals load power plus losses.
