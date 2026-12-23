# Equipment illustrations

Select the DC supply, induction motor, relay coil, or switched resistor bank. In the inspector, open **Equipment detail → Open equipment plate**. Use the numbered markers to identify physical parts. Each plate also lists the actual Galvani terminals and explains which aspects of the physical component the model omits. The motor has an exterior and a separate cutaway showing the stator winding, rotor and output shaft.

**Overview** switches to a clean component view. For the motor this is the new exterior; for the other devices it is the 2.4 image. The four original part silhouettes are used in the rack and equipment catalogue. Switches, jacks, measured values and exported schematic symbols are drawn by the simulator. Generated images are illustrations for identification, not manufacturer photographs, rated physical models or wiring directions.

## Origin and loading

- Four new component studies were generated with the built-in OpenAI ImageGen tool by editing Galvani's original 2.4 four-view atlas. The instruction was to retain the motor, transformer, relay and resistor-bank identities, improve mechanical and material detail, omit all lettering and connection overlays, and isolate them on a transparent background. Alpha-preserving crops were resized to 576 × 576 WebP.
- The matching motor cutaway was generated separately with the new motor exterior as reference. The instruction was to retain the housing and shaft orientation while opening a window onto the copper stator winding and coaxial rotor. Its alpha-preserving crop is 704 × 704. It illustrates construction, not calibrated geometry.
- Art is embedded in the single-file HTML from `app/assets/inspection25-*.webp`; the original `insert-*.webp` source images remain in the project. The app does not contact an image service. The offline inspector reuses the same assets in the small and large views.
- No third-party photographs or Festo assets are included. Reusable test: `python tests/equipment-art25-browser.py Open_Galvani.html --chrome PATH --proof YOUR_FOLDER`.
