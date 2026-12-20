# Cardboard

[Play Cardboard](https://drygriff.github.io/cardboard-game/)

A 3D cardboard sandbox for one to four players. It opens on a solo worktable. All six starter pieces use editable patterns. Try pinning the cottage wall with **2**, then hit **1** and drag its green door. Double-click the cottage to see the hinge on Fold 6.

## Make a piece

1. Click **Create** or press **C**. Sketch a closed outline with Freehand or choose Polygon, Rectangle or Ellipse. **Keep inside** trims the sheet to that outline. The editor then switches to **Cut away** for windows and holes. **Add** joins material to your shape or creates a separate piece if you draw across a gap.
2. Use **Line cut** for straight slits and **Discard** to remove scraps. Under **Draw**, pick a marker or fill a panel. Choose Square, Triangular or Hexagonal beside **Snap** to draw on grid vertices. Toggle **Snap** to draw freely. Shift constrains lines to 45° steps on a square grid and makes circles and squares.
3. Drag a **Crease** across the cardboard. It extends to the flap edges. Drag an endpoint to adjust it. The largest panel stays still unless you choose a different **Base**. Swipe across several creases with **Erase folds**, or use **Clear all creases**. One undo brings them all back.
4. Open **Fold**. Drag a flap directly, use a slider or type a signed angle in degrees. Right-drag to orbit. The selected crease glows yellow. The preview holds its position as you fold. Use the reset view button to frame the new shape. Try adding parallel folds with opposite angles. If crossing creases pull the same panel in two directions, cut a slit from the edge to the crossing to free a flap.
5. Set the size and optionally **Stand upright**. Click **Place object** to drop it into the active game. Editing a piece lets you update it or place a copy.

Use the save icon to keep designs in this browser and the folder icon to reopen them. Save before closing an edit you want to keep. Tables are session-only. A new unfinished sheet stays available through Create until placed or the page is reloaded.

## Hinges and motors

Tick **Hinge** on any crease in Fold to make it flexible on the table. Set Min and Max in degrees. The current fold angle is the starting pose. **Powered** is optional and makes the hinge sweep between the stops at the specified speed. Gravity, heavy loads and obstacles can affect the motion.

Try a single fold on a rectangular sheet. Set the hinge from 0° to 90°, turn on Powered and place it. Pin the base while leaving the flap free. Use **P** or the motor button to stop or restart all motors on the selected design. Stopping a motor leaves a passive hinge.

## Build an assembly

Cut all the way through a sheet with **Line cut**, or use **Add** to draw a second shape away from the first. In **Fold → Arrange & glue**, select a piece in the list or click a face. Drag to move it, hold Shift for height, or enter exact positions and rotations. Position units match the flat pattern, with the origin at the sheet centre.

- **Glue in place** preserves the pose you arranged. Click the receiving face to bond them. You can also use this to bridge a gap.
- **Stack & glue** aligns the selected face to the face you click and accounts for the thickness of the cardboard.
- **Unglue** releases the selected piece and keeps its current pose.

When a flap moves, any pieces glued onto it move with it. Loose pieces simulate independently. Grab and pin apply to the part you click. Copy, edit, delete and undo apply to the whole design.

## Snapping and colour

**Smart snap** starts on in both views. In Cut & draw it finds corners, edge midpoints, nearby edges and horizontal or vertical alignments. Explicit grid snapping takes priority. In Fold it catches common angles every 15° and aligns nearby vertices and edge midpoints while arranging. Typed angles stay exact.

Under **Draw**, press **I** or click the eyedropper to sample a colour. **Add colour** starts from the selected swatch and supports HSV sliders and six-digit hex. The sidebar shows visible colours and keeps unused swatches available for this editing session. Reopening a design rebuilds the palette from its visible paint.

## Controls

| Input | Action |
| --- | --- |
| Left drag on a piece | Lift and move. Release while moving to throw |
| Scroll while holding | Raise or lower |
| Hold right-click while left-dragging | Rotate a piece, up to 240° per second |
| Add Shift while rotating | Roll around the camera axis with horizontal movement |
| P | Toggle the selected design’s motors |
| Hold Shift while grabbing | Move left, right, up or down in a vertical plane facing the camera |
| 2, 3, 4, 5 while grabbing | Immediately pin, copy, edit or delete the grabbed piece |
| Ctrl/Cmd + Z on the table | Restore your last deletion, including its pose and pin state. Each player can undo up to 20 deletions until leaving or resetting the table |
| F, Delete | Toggle pin or remove selected piece |
| 1–5 | Grab, Pin, Copy, Edit, Delete |
| C, E | Create or edit selected piece |
| Right drag or drag empty space | Orbit |
| Shift + drag empty space or middle drag | Pan |
| Scroll, H | Zoom or reset camera |
| Touch | Drag to grab or orbit. Pinch to zoom and slide two fingers to pan |
| Ctrl/Cmd + Z, Shift + Ctrl/Cmd + Z | Undo or redo in the editor |
| Enter, Esc | Finish a polygon, cancel a stroke or close the editor |

The pencil, ruler and tape sit outside the play area. Small cardboard offcuts decorate the mat. Settings includes sound volume, mute, camera and editor sensitivities, control hints and graphics quality. Preferences stay in your browser. Use Settings to clear the playable objects or bring back the starter scene.

## Play with friends

Open **Multiplayer → Host this table**. Share the code or copy an invite link. Friends can open the link or type the code under **Multiplayer → Join**. Hosting keeps your existing table. Guests return to their own solo table when they leave. Each player has a private editor. Only placed objects are shared, and the simulation continues during editing.

The host runs physics. Keep that tab open and active. Anyone with the code can change or remove objects, so invite people you trust. PeerJS Cloud handles signaling for WebRTC. Connection success depends on both networks and the signaling service. There is no dedicated game server, guaranteed relay or host migration.

## Build and run

Use recent Node.js and npm. Chrome is needed for the browser checks.

```sh
npm ci
npm start
npm test
npm run check
npm run test:room
```

The [development server](http://127.0.0.1:4174/) rebuilds on refresh. The room test uses four isolated browser contexts and live signaling. Set `CARDBOARD_URL` to test another deployment.

Run `npm run build` before committing. GitHub Pages serves the generated `index.html` from the root of `main`. Fonts, styles, scripts and Rapier WebAssembly are embedded, so the downloaded HTML can also run solo offline in a WebGL 2 browser. See [third-party licenses](LICENSES.txt).

## Design notes

- `src/pattern.js` compiles a versioned design with cut polygons, ink strokes, crease endpoints and signed angles. It derives panels, their adjacency graph and local hinge axes, propagates transforms from a base, and partitions each face into convex pieces. The renderer and simulation share this geometry.
- `src/editor.js` and `src/preview.js` handle local edits and preview. `src/examples.js` builds the six starting pieces with the same design format.
- `src/world.js` owns the 60 Hz Rapier simulation. The assembly compiler in `src/assembly.js` groups rigid folds and glued panels into bodies and joins flexible ones with limited revolute joints. Thin convex prisms preserve holes. The table supports 36 objects and 24 creases per design. Direct hinge neighbours do not collide with each other. Closed hinge loops and cyclic glue bonds are unsupported.
- `src/net.js` and `src/main.js` route player actions to the host. Guests receive designs on creation or join, followed by compact pose updates. Editing replaces a body only if its original is still available.
- A future behaviour layer can map validated actions to host-side physics operations. This build has no AI integration, API key fields or player avatars.
