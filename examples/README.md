# Reuse a Galvani drawing

`voltage-divider.svg` and `voltage-divider.tex` come from **File → Export circuit drawing…** on the default bench. `voltage-divider.pdf` is the vector figure typeset from the included LaTeX, not a screenshot of the bench.

The matching `series-rlc.svg`, `series-rlc.tex` and `series-rlc.pdf` set shows a sinusoidal source with a resistor, inductor and capacitor. It was exported from the Series RLC bench and compiled independently from its TeX file.

- **Vector artwork:** open the SVG in a browser or vector editor. Its printed values, linework and text stay scalable.
- **Editable source:** use a local TeX installation that includes the **standalone**, **PGF/TikZ** and **CircuiTikZ** packages. Run `pdflatex -no-shell-escape -halt-on-error voltage-divider.tex`. More than one TeX run is not required.
- **In a paper:** include the compiled PDF with `graphicx`. Give the complete worksheet the full text width; it has small auxiliary labels that become hard to read in one narrow column. For a two-column article:

```latex
% In the preamble:
\usepackage{graphicx}
% In the document:
\begin{figure*}
  \centering
  \includegraphics[width=\textwidth]{voltage-divider.pdf}
  \caption{A 12 V divider measured across its lower 1 k\ensuremath{\Omega} resistor.}
  \label{fig:galvani-divider}
\end{figure*}
```

To compare changes, set R2 to 2000 Ω on the running bench and export again. R2's value in the drawing changes; moving a module between bays without unplugging it doesn't change the electrical drawing.

For a report about a sweep rather than its circuit, see the [saved delta experiment](parameter-sweep/README.md) and [sweep practical](../docs/guide/parameter-sweep.md).
