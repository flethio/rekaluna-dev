// Adapted from OpenTempl's pointer drag helper. It listens on the window so a
// transform continues predictably after the pointer leaves a small handle.
export function startDrag(
  event: { pointerId: number; clientX: number; clientY: number },
  move: (event: PointerEvent, dx: number, dy: number) => void,
  up?: (event: PointerEvent, moved: boolean) => void,
  threshold = 3,
) {
  const startX = event.clientX;
  const startY = event.clientY;
  let moved = false;
  const onMove = (current: PointerEvent) => {
    if (current.pointerId !== event.pointerId) return;
    const dx = current.clientX - startX;
    const dy = current.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < threshold) return;
    moved = true;
    move(current, dx, dy);
  };
  const onUp = (current: PointerEvent) => {
    if (current.pointerId !== event.pointerId) return;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    up?.(current, moved);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}
