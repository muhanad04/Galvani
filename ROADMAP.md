# Roadmap

Goal: an electromechanical training bench that covers what a LabVolt-style course needs, runs offline from one file, and shows its working. Order matters more than dates.

## Next: finish transformers

The single-phase transformer arrived in 3.3, with polarity, open-circuit, short-circuit and regulation benches.

- [ ] Three-phase banks: wye and delta combinations from three units. Needs more rack bays and a neutral on the three-phase supply.
- [ ] Autotransformer and centre-tapped secondary.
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
