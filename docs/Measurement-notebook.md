# Measurement notebook

Connect a meter and turn on **Bench power**. Open **Tools → Data table**, then choose **Record readings**. Each capture keeps the available readings in SI units, the time, and a copy of the circuit's settings and leads.

A parameter sweep is different: it solves a copy of the circuit at several settings and saves its own experiment file. Sweep points do not appear in this notebook.

- **Run:** a newly opened, reset, or replaced bench starts a new run. Renaming the active bench does not start a new run. Even identical bench names never cause two experiments to share a baseline.
- **Setup:** changing electrical parameters, connected leads, AC/DC mode or AC frequency can create a new numbered setup within the same run. Switching a branch off is a meaningful experimental change, not a reason to reject a comparison.
- **Comparisons:** the run, instrument and channel, probe connections, units, AC conventions and frequency must agree. A dash means there is no comparable reading. It does not mean zero change. An unplugged probe does not record a zero.
- **Probe connections and bench setup:** inspect which terminals were connected to each meter input. **Save captured setup** exports the selected circuit as a normal bench file. Open that through **File → Open bench**. It starts powered off and creates a new run when you retry the experiment.
- **XY plot:** choose two measured signals from the selected run. Galvani pairs them only when recorded together. The graph shows actual signed SI coordinates and leaves out incomplete pairs. Use this to plot power against measured current, not capture number against power.

## Handoff

**Save notebook** downloads `.galvani-notebook.json`. It preserves all captures, setup snapshots and the selected plot and axes. Open it with **Open notebook…** in the same Data table. The bench and its power setting stay unchanged. New readings belong to the live run, not the imported run. Galvani asks before replacing the open notebook. Save the notebook before closing if you want to keep new readings.

**Export all CSV** saves the readings for a spreadsheet. Capture number, bench label, instrument, channel, mode, frequency (Hz), value (SI), unit, phase (degrees), and finite voltmeter input resistance (Ω) are written as before. CSV cannot identify the wiring or rebuild a historical experiment. Keep the notebook with it for provenance.

The 80-capture limit applies to the active notebook. Galvani does not estimate absent readings, create an automatic inter-run calibration, or provide a tamper-proof laboratory record.
