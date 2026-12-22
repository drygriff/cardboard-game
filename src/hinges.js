// The dial, Details and group edits all respect the same stops. A new
// hinge must include the current angle, even on a tightly folded sheet.
export function hingeFor(fold, span = 90) {
  return fold.hinge ?? {
    min: Math.min(-span, fold.angle),
    max: Math.max(span, fold.angle),
    powered: false,
  }
}
export function limitAngle(fold, value) {
  return Math.min(fold.hinge?.max ?? 180, Math.max(fold.hinge?.min ?? -180, value))
}
export function editHinge(fold, field, value) {
  const hinge = { ...hingeFor(fold) }
  if (field === 'min') hinge.min = Math.min(hinge.max - 1, Math.max(-180, value))
  if (field === 'max') hinge.max = Math.max(hinge.min + 1, Math.min(180, value))
  if (field === 'powered') hinge.powered = value
  const next = { ...fold, autoJoint: undefined, hinge: field === 'enabled' && !value ? null : hinge }
  next.angle = limitAngle(next, fold.angle)
  return next
}
