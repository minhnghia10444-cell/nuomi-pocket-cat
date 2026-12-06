"use strict";

(() => {
  const bubble = byId("floating-pet");
  const positionKey = "nuomi-floating-position";
  let gesture;
  let dragged = false;
  let position;
  const middle = (min, value, max) => Math.max(min, Math.min(value, max));

  function move(x, y) {
    const size = bubble.offsetWidth;
    const limitX = Math.max(12, innerWidth - size - 12);
    const limitY = Math.max(12, innerHeight - size - 12);
    const left = middle(12, x, limitX);
    const top = middle(12, y, limitY);
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    position = { x: left / innerWidth, y: top / innerHeight };
  }

  try { position = JSON.parse(localStorage.getItem(positionKey)); } catch {}
  function restore() {
    if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) move(position.x * innerWidth, position.y * innerHeight);
  }

  bubble.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    dragged = false;
    const box = bubble.getBoundingClientRect();
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, left: box.left, top: box.top };
    bubble.setPointerCapture(event.pointerId);
  });
  bubble.addEventListener("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const x = event.clientX - gesture.x;
    const y = event.clientY - gesture.y;
    if (Math.hypot(x, y) > 6) dragged = true;
    if (!dragged) return;
    bubble.dataset.dragging = "true";
    move(gesture.left + x, gesture.top + y);
  });
  function release(event) {
    if (gesture?.id !== event.pointerId) return;
    gesture = undefined;
    delete bubble.dataset.dragging;
    if (dragged) {
      try { localStorage.setItem(positionKey, JSON.stringify(position)); } catch {}
    }
  }
  bubble.addEventListener("pointerup", release);
  bubble.addEventListener("pointercancel", release);
  bubble.addEventListener("click", (event) => {
    if (dragged && event.detail) {
      dragged = false;
      return;
    }
    byId("open-chat").click();
  });
  window.addEventListener("resize", restore);
  restore();
})();
