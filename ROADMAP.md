# Roadmap

Goal: an electromechanical training bench that covers what a LabVolt-style course needs, runs offline from one file, and shows its working. Order matters more than dates.

## Next: transformers

The largest gap. Every electromechanics course starts here and Galvani has no transformer.

- [ ] Single-phase transformer module: coupled windings, turns ratio, winding resistance, leakage, core loss. An earlier prototype has a model checked against ngspice to port.
- [ ] Polarity dots on the faceplate, schematic and CircuiTikZ export.
- [ ] Benches: voltage ratio, polarity test, open circuit, short circuit, regulation with R, L and C loads.
- [ ] Three-phase banks: wye/delta combinations from three single-phase units.
- [ ] Saturation and inrush, only once there is a nonlinear time-domain solver.

## Then: machines on the ordinary bench

- [ ] Put the induction motor in the main solver. It is currently a separate two-module trainer.
- [ ] DC machine: separately excited, shunt and series; motor and generator.
- [ ] Synchronous machine, then join the synchroscope to the bench.
- [ ] A shaft link between machines and the dynamometer.

## Solver

- [ ] Time-domain simulation of the whole bench, replacing the separate step and relay models.
- [ ] Diodes, thyristors and transistors for power electronics courses.
- [ ] Neutral terminal on the three-phase supply; resistive, inductive and capacitive load modules with switched steps.

## Bench and interface

- [ ] Multi-select: move, duplicate and delete a group.
- [ ] Leads that avoid covering module names and socket labels.
- [ ] Choose a lead's colour.
- [ ] Prefixes (`10k`) in the frequency and sweep fields, as the inspector already accepts.
- [ ] More than nine rack bays, or several racks.
- [ ] Dark theme.
- [ ] Arabic interface, with right-to-left layout.

## Project

- [ ] Fold the version-numbered style sheets into one per area.
- [ ] Merge the browser suites by area; they are still split by the version that added them.
- [ ] Test in Safari and on real phones and tablets.
