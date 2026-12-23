# Editable circuit figures

Use **File → Export circuit drawing → Download LaTeX**. The app exports a standalone text source, not a screenshot or a linked SVG. Preview and export use the same electrical net groups and part positions. The schematic and physical rack are intentionally different views: moving an instrument on the rack does not reroute a drawn circuit.

## Compile a figure

Save the downloaded file as `schematic.tex`. With a TeX distribution containing [CircuiTikZ](https://ctan.org/pkg/circuitikz) and [standalone](https://ctan.org/pkg/standalone), run:

```sh
pdflatex -no-shell-escape -halt-on-error schematic.tex
```

This writes a cropped vector PDF. It needs no Galvani installation, external artwork, network request, or shell escape. The app does not run a TeX engine inside the browser. Use its **Print / PDF** or **Download SVG** if you do not want to use TeX. The PDF and the SVG use the same pin graph, but fonts and the exact symbol contours may differ.

To insert the compiled figure into a paper, load `graphicx` in the paper preamble and place this in the text:

```tex
\begin{figure}[htbp]
  \centering
  \includegraphics[width=\linewidth]{schematic.pdf}
  \caption{Voltage divider with the voltmeter across the lower resistor.}
  \label{fig:divider}
\end{figure}
```

Replace the example caption with one describing the actual circuit. The example assumes a full-width, single-column document. In a two-column paper, use `figure*` for a full-width worksheet; small net labels become hard to read if the sheet is squeezed into one narrow column. Keep the source beside the PDF if someone needs to edit it later.

## What is editable

- Resistors, capacitors, inductors, and switches use native CircuiTikZ bipoles. The resistor convention follows the choice in Galvani; open and closed switch states get distinct glyphs. Named coordinates are numeric identifiers rather than code made from untrusted bench names.
- Sources, meters, other equipment, wires, filled junctions, unpatched ports, and labels are editable TikZ lines, shapes and text. This preserves the Galvani pin meanings. Approximate custom blocks are not transistor-level component models.
- Each net is also listed as a TeX comment with its pin membership. Comments are documentation, not runnable SPICE or electronic-design files. Editing a net comment does not move a wire. Separate terminals shown as open have not been patched; that does not mean a deliberate designer “no-connect.”
- If a patch cannot be represented by the supported automatic circuit layout, the drawing can show equipment and labeled terminals instead of guessing a wire route. Matching net names represent connected points. Checks for a short or open circuit still belong in the simulator.
- For a part edit, search its `% R1`-style comment and change the following pair of coordinates or `to[...]` path. If an endpoint moves, update its adjoining lead. The units, polarity marks, and labels are independent drawing objects.
- Common SI symbols (Ω, µ, ±, °), punctuation and common Latin diacritics are encoded. For other characters the TeX source stores their Unicode scalar values. With pdfLaTeX they appear as explicit `[U+....]` markers rather than a missing glyph; the file remains compilable. Under XeLaTeX or LuaLaTeX you may select a font for your script and configure shaping/direction yourself. Exact Arabic directionality and fonts have not been certified for these two engines. SVG is the simpler choice when your system has the desired font.

The exported figure describes the current **patch**, not a calibrated wiring or construction diagram. Generated equipment photos are not imported into the electrical figure.
