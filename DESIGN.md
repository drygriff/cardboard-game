# What makes BoardSlop work

A player cuts a lopsided dog out of cardboard, folds a few joints, types “dog” and drops it on a friend's table. It gets up and chases a thrown house. The player can pick it up, become the dog, or go back and change how a knee bends. **It should still be their lopsided dog at every step.**

That is the design test for new features. [README.md](README.md) describes the current controls. [DEVELOPMENT.md](DEVELOPMENT.md) explains how the implementation fits together.

## Let the first attempt work

**Cut → Fold → Describe** is the short path. A player can stop early and place a prop. For something that moves, the ideal last step is one answer to “What is it?” Ordinary language can combine a noun, modifiers and other properties. Players should get a useful result without learning the timeline, picking behaviours from a list or building a prescribed skeleton.

| When a player wants to… | Put the first interaction here | Leave room to refine it |
| --- | --- | --- |
| Sketch something | Select, Freehand, Draw and Crease on the mat | Shapes, More, grid choice, snapping and detail |
| Bend a flap or give it a motor | Drag the flap or joint, adjust stops, toggle Hinge and Power in the view | Exact values, multi-selection, groups and a timeline |
| Make a moving character | Describe it and preview the best guess | Adjust parts, correct joint roles, edit clips and labels |
| Put another toy on the table | Click a library thumbnail or drag it into place | Pencil to edit, Manage for files and folders, Add to reuse parts in a sheet |

Keep the common action visible. Move complexity into an optional refinement when the player can already get a good result. A useful suggestion belongs beside the result, where the player can accept it or keep what they made.

## Keep the construction meaningful

- **A flat cutout is a complete creation.** A rigid person can be inhabited. A powered fold can run a machine without making it a creature. A humanoid is one possible arrangement of a creature. Support flat, articulated, glued and fully folded designs along the same path.
- **Build examples with tools players have.** The basketball is an inked sphere pattern. The hoop has a real opening. The cottage door swings on an ordinary hinge. A new primitive should leave editable cardboard, folds and groups. Scale examples against one another on the table, since thumbnails can make a person and a house look equally large.
- **Respect what is connected.** Follow glue and adjacent panels through the folded shape. Several creases can share the work of a single anatomical joint. A loose scrap on the same sheet can move independently. A projectile can be a separate design. Avoid assuming every piece is a limb or every crease is a motor.
- **Make the material legible.** Preserve the kraft texture, ink and visible fold edges as a shape moves between views. Keep decorative tools outside the playable area so players can tell what they can grab. Erasing ink should reveal the cardboard underneath.

## Guess generously and preserve the player's decisions

1. Start from the geometry and the player's own creases. A flat outline can reveal limbs even with no joints. A folded assembly may need connectivity, orientation and surface measurements. A tool can have a usable grip or muzzle with no crease at all.
2. Offer a best guess where there is evidence. For suitable flat characters, show the proposed creases by default and wait for **Add creases** before changing the pattern. A **static** description is an intentional choice. It suppresses automatic articulation and starts with autonomous play off.
3. Make uncertainty easy to fix. Let someone point at a face or select several creases to identify one joint. A missing hand should leave the rest of a usable character intact. Preserve explicit assignments, edited settings and authored tracks when regenerating guesses.
4. Check the result on a different construction. A fix for one silhouette should survive changes in proportions, posture and orientation. Use a [detection report](README.md#share-a-detection-example) to separate the original prediction from the player's corrections.

## Give words reusable effects

The vocabulary can grow faster than the number of simulated behaviours. Resolve names and aliases into capabilities when the player submits a description. A beetle can inherit the general Creature behaviour today. Adding special beetle behaviour later should leave existing saves alone.

For example, a person holding a basketball favours a matching hoop. They can also throw that ball at a soccer goal or aim a custom throwable at either target. The shared ingredients are an object to throw, a target with a point and direction, and an optional preference. Let physics decide the outcome. A new sport can often reuse those ingredients. Introduce a new action when the interaction itself changes.

Keep generated work ordinary and editable. A sword uses a grip and a swing action. Its wielder can layer an arm clip over walking. A non-creature with a powered hinge starts with a looping Idle clip. Timing lives in the same animation editor for both.

## Let the table surprise people

**Describe, animation and AI serve different purposes.** Describe uses local vocabulary and the shape of the cardboard to set up the design. Clips move joints. Creature AI chooses when to act on the host. A player who turns off AI should still be able to walk, jump and swing a sword while inhabiting their character.

Ordinary creatures start with autonomous play enabled so a player can discover what happens by dropping things nearby. Keep a visible on/off switch. With AI off, players can still guide or inhabit a creature. A player can take a toy from a creature or point out something for it to investigate. Even an inhabited character remains a physical thing someone else can grab.

Prefer predictable physical responses over a perfect pose. Legs should hold a standing character without launching it on landing. A dog chasing a house should stop at its surface. Ragdoll, release and Unstick give players ways out of awkward situations. Try carrying a tool, grabbing its owner mid-action and then letting go.

## Preserve direct control and easy recovery

- Keep the preview steady while a flap rotates. Let players change a modifier during a drag. Support both dragging and typing numbers. A drag should take one undo, even after crossing several joints.
- Keep Cut free by default. Grid snap and Smart snap are separate opt-ins there. Fold has its own Smart snap, initially on. Scrolling while grabbing zooms the camera. Height changes are deliberate.
- Keep drafts private and the shared table running while someone edits. Placing a design shares a copy. Adding one to a sheet and embedding a payload also make independent copies. Protect built-ins and let players save their own variations.
- A friend joining late should see the same objects and physical outcomes. Each player keeps their own library, camera and deletion history. Solo creation and play should continue to work offline.

When deciding between implementations, ask whether a player could make a different-looking version, understand what the game inferred, change one part, and play with it immediately. A built-in that works only by its display name misses that goal.
