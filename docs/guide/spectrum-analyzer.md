# Spectrum analyzer

In **Load a bench**, select the RC low-pass filter, turn on bench power, and open **Instruments → Spectrum analyzer**. The analyzer follows the differential A/B scope jacks, not the name of the exercise.

## AC: what passes through the filter?

Pick a virtual square-wave test signal. Its fundamental uses the source's RMS setting; odd orders have RMS magnitudes in proportion to 1/h (square) or 1/h² (triangle). Sine has only a fundamental. The existing single-frequency MNA engine solves the actual wired linear board once for each excited order. This is an instrument-local what-if test: closing it returns to the unchanged sinusoidal AC bench. No waveform is distorted by a nonlinear device in this model.

On the stock 1 kΩ, 1 µF RC board at cutoff, the fifth harmonic is filtered more strongly than the fundamental. In a 15-order 5 V RMS square test, channel A should read about 45.00% THD relative to its fundamental; B about 16.33%. Set the cursor to order 3 on B: the expected value is (5/3)/√10 = 0.52705 V RMS. Sine on B is still attenuated but the distortion ratios become zero.

Two percentages are shown. Both use the root sum of squares of orders 2 through the selected last order as numerator. **THD / fundamental** divides by order 1 RMS. **THD / total AC** divides by the root sum of squares of orders 1 through that limit. An unmeasured or zero denominator is not reported as zero distortion. The limit is 15, 25, 40, or 51, not infinity. The 40-order option matches the frequency-order convention documented for the reference analyzer; it does not imply matching acquisition hardware, nonlinear power electronics or the vendor's API.

Exactly one energized AC source and at least one fully connected differential scope channel are needed. Multiple AC sources are not probed. The model supports only the bench's linear single-phase network, not a three-phase motor simulation, real-world tolerances, arbitrary injected waveforms, sampling noise, or generated harmonics. DC supply values are suppressed in the AC small-signal equivalent. Changing source phase does not alter this one-source magnitude test. AC CSV contains one row per order and both measured channels; unpatched channels are empty.

## DC: which frequencies appear in one step?

Load a supported RC/RL/RLC step fixture and turn on bench power. The analyzer captures the wired zero-initial-energy DC step, including its first pre-step point, in 512 uniformly spaced samples. Each displayed interval has 16 internal solver substeps. The two channels share a sample clock. Set the record length and choose a periodic Hann or rectangular window. Source settings and the board remain unchanged.

The unweighted record mean appears on its own. The instrument subtracts this mean before tapering, then uses a one-sided radix-2 FFT. The positive-frequency bins show |FFT|·2/Σw in V peak; at the unique Nyquist bin the factor is 1, not 2. Values are magnitudes, not densities or RMS. With sampling rate Fs and N samples the bin spacing is Fs/N; the equivalent noise bandwidth is Fs·Σw²/(Σw)². The 5 ms setting spans the first to last sample (511 intervals). Its bin spacing is 199.609 Hz, not 200.000 Hz. For a very short record a slow ring can occupy less than one bin. Choose a longer record if you need narrower spacing; it also lowers the Nyquist frequency at fixed sample count. There is no antialias filter. Leakage, the chosen window, numerical integration, and record endpoints affect the spectrum. Do not interpret a transient's spectral bins as harmonic distortion.

[Reference instrument conventions (Festo Didactic, LVSIM-EMS Help, pp. 74–78)](https://lvsim.labvolt.com/Help/HelpEms_EN.pdf#page=74) · [Windowed spectral analysis, SciPy signal processing guide](https://docs.scipy.org/doc/scipy/tutorial/signal.html#spectral-analysis). The implementation is independent; neither vendor software nor SciPy is bundled.
