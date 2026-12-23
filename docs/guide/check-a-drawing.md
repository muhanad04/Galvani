# Check a circuit drawing

You can check the default example without installing development tools:

1. Open the standalone app on the voltage-divider bench and switch on its supply. VM1 should read 6 V. Switch off again: drawing export remains available.
2. Choose **File → Export circuit drawing…**, then **Connections**. R1.b, R2.a and VM1.p share the midpoint. VM1.n belongs to the return with V1.n and the ground jack.
3. Export SVG, move one module without detaching its leads, and export again. The electrical drawing stays the same. Change R2 from 1 kΩ to 2 kΩ: the new figure should say 2 kΩ and the powered meter should now read 8 V.
4. Select the zigzag resistor convention. Shape changes, but net membership, value and polarity do not. PNG is made of pixels. SVG, browser print and the compiled LaTeX figure keep the lines and text scalable.
5. For an incomplete circuit or multi-terminal equipment that cannot use a connected template, look for matching net labels and open terminals instead of guessing what the patch does.

## Repeat release checks

From the source archive, use an existing esbuild 0.25.12 and Node, or run the build instructions in the root README. Run `node --test` or `python3 tools/pack.py --verify` for an extract-and-rebuild check.

The browser checks below use Python Playwright, a Chromium executable, Pillow and PyMuPDF. A local TeX distribution with CircuiTikZ and standalone is needed only for `--tex`. Use an empty output directory; these scripts overwrite named evidence files.

```sh
python3 tests/drawing25-browser.py Open_Galvani.html --chrome /path/to/chromium --proof ./check/drawings --tex
python3 tests/print25-browser.py Open_Galvani.html --chrome /path/to/chromium --proof ./check/long-print
python3 tests/equipment-art25-browser.py Open_Galvani.html --chrome /path/to/chromium --proof ./check/plates
```

The drawing check exercises export buttons with networking disabled, independently groups physical leads, parses downloaded SVG, and compiles actual downloaded TeX when requested. The print check imports a 64-module bench and verifies six PDF pages contain all 64 searchable designators, with one shared net across the first and last pages. The equipment check inspects actual artwork, live terminal positions and controls. No test certifies use as wiring instructions for real hardware. Printer drivers and custom TeX fonts may differ from the tested setup.
