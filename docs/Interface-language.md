# Writing for the bench

The screen is for patching, adjusting, and reading. Before adding a sentence, remove it and run the task. Put it back only if the operator loses a necessary decision, a measurement fact, or a way to recover.

## Put information where it is needed

| On the bench | In Help or the practical |
|---|---|
| **Parameter sweep**, Start, Stop, Points, units, **Run sweep** | Each point solves a separate powered copy. The live bench and its power setting do not change. |
| **Run sweep to update results** beside a stale plot | How settings, connections, units, and source build are stored in an experiment file. |
| A missing sample and its reason | Why an unconnected scope input is unresolved, while two probes on one node can legitimately read 0 V. |
| One label for each file action: **Save bench**, **Save notebook**, **Download experiment JSON** | Which file stores leads and settings, readings with setups, or sweep results, and what happens on reopen. |

Do not add a subtitle that repeats the title, a description that reads the controls aloud, or an announcement for state the next panel already shows. Keep warnings and results available to assistive technology even when visual text can go.

## Keep the reading and state honest

- Use the nouns printed on the instrument. A **socket** is a target on the board; a **terminal** belongs in a circuit drawing. Keep VM1 and B+ where they locate a measurement.
- Name the quantity and its reference before shortening it. RMS voltage is not signed active power. A real zero keeps its unit. An unavailable sample keeps its reason, not a plotted zero.
- Describe a failed control at the point of failure. For example, **Use positive start and stop values for logarithmic spacing** tells the operator what to change. Do not leave a disabled command with an undiscoverable reason.
- Distinguish the live bench, a browser draft, and a downloaded file. Do not claim a disk save if the browser only accepted a download request. Opening an experiment shows archived results; it does not rerun the experiment. State labels must change when the result becomes stale.

## Review against real tasks

Start with the 6 V voltage divider. Change R2 and confirm 8 V. Run a sweep; change its input; reopen an archived run. Open a notebook without touching the live bench. Check the failure case and narrow screen as well as the successful path. If a sentence helps only the reviewer and not the operator, take it out.

The deletion test comes from [theclaymethod/unslop](https://github.com/theclaymethod/unslop#philosophy). [nattergabriel/unslop's UI notes](https://github.com/nattergabriel/unslop/blob/main/skills/unslop/references/ui-copy.md) informed the distinction between action labels and supporting prose. [KiCad's DC sweep](https://docs.kicad.org/10.0/en/eeschema/eeschema.html#dc-sweep-analysis-dc) and [Analog Devices' Scopy network analyzer](https://developer.analog.com/docs/scopy/plugins/m2k/network_analyzer/#sweep-settings) show actual sweep controls with the explanatory material kept in the manual. leKit's web, data, and verification methods guided action priority, file state, and task-based checks. No reference code is required by the app.
