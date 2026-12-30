// Position is per browser tab. No chat contents or microphone permissions persist.
export function mountDock(toggleChat) {
  const dock = document.querySelector("#tomDock");
  const button = document.querySelector("#tomToggle");
  const chat = document.querySelector("#tom");
  const label = document.querySelector("#dockLabel");
  const mic = document.querySelector("#wake");
  const margin = 12;
  const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
  let targetX = Infinity,
    targetY = Infinity,
    drag,
    moved = false;
  function place() {
    if (dock.hidden) return;
    const width = document.documentElement.clientWidth,
      height = window.innerHeight;
    const x = clamp(targetX, margin, width - dock.offsetWidth - margin);
    const y = clamp(targetY, margin, height - dock.offsetHeight - margin);
    dock.style.left = x + "px";
    dock.style.top = y + "px";
    if (!chat.hidden && chat.classList.contains("floating")) {
      // Prefer a side of the launcher, and reserve space for it on small screens.
      const gap = 10;
      const right = x + dock.offsetWidth + gap;
      const w = chat.offsetWidth;
      const side = x - gap - w >= margin || right + w + margin <= width;
      const topSpace = y - gap - margin;
      const below = y + dock.offsetHeight + gap;
      const useTop = topSpace >= height - below - margin;
      const available = side
        ? height - 2 * margin
        : Math.max(topSpace, height - below - margin);
      const h = Math.min(680, available);
      chat.style.height = h + "px";
      chat.style.left =
        (side
          ? x - gap - w >= margin
            ? x - gap - w
            : right
          : clamp(x + dock.offsetWidth - w, margin, width - w - margin)) + "px";
      chat.style.top =
        (side
          ? clamp(y + dock.offsetHeight - h, margin, height - h - margin)
          : useTop
            ? y - gap - h
            : below) + "px";
    }
  }
  function move(x, y) {
    targetX = clamp(
      x,
      margin,
      document.documentElement.clientWidth - dock.offsetWidth - margin,
    );
    targetY = clamp(y, margin, window.innerHeight - dock.offsetHeight - margin);
    place();
  }
  button.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    moved = false;
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: dock.offsetLeft,
      top: dock.offsetTop,
    };
    button.setPointerCapture(e.pointerId);
  };
  button.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    move(drag.left + dx, drag.top + dy);
  };
  button.onlostpointercapture = () => {
    drag = null;
  };
  button.onclick = (e) => {
    if (!moved || !e.detail) toggleChat();
    moved = false;
  };
  button.onkeydown = (e) => {
    const delta = {
      ArrowUp: [0, -24],
      ArrowDown: [0, 24],
      ArrowLeft: [-24, 0],
      ArrowRight: [24, 0],
    }[e.key];
    if (!delta) return;
    e.preventDefault();
    move(dock.offsetLeft + delta[0], dock.offsetTop + delta[1]);
  };
  window.addEventListener("resize", place);
  new ResizeObserver(place).observe(dock);
  return {
    show(available, opened, floating) {
      dock.hidden = !available;
      chat.hidden = !opened;
      chat.classList.toggle("floating", floating);
      if (!floating) chat.removeAttribute("style");
      button.setAttribute("aria-expanded", String(opened));
      button.setAttribute(
        "aria-label",
        opened ? "Close chat" : "Open Tom chat",
      );
      button.title =
        (opened ? "Close" : "Open") + " chat · drag or use arrow keys to move";
      place();
    },
    state(text, active) {
      label.textContent = text;
      mic.setAttribute("aria-pressed", String(active));
      mic.title = active ? "Stop microphone" : "Enable Hey Tom";
      mic.setAttribute("aria-label", mic.title);
      dock.classList.toggle("calling", active);
      place();
    },
  };
}
