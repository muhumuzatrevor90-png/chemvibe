// cursor-ribbon.js
const PALETTES = [
  ["#f9676b", "#53c2e8", "#6958d5"],
  ["#55d6bc", "#35c4e8", "#7c5cff"],
  ["#f83f6a", "#f8a2e8", "#ff908a", "#68aad5"],
  ["#22d3ee", "#4ade80", "#facc15"]
];

const STRAND_COUNT = 5;
const TRAIL_LEN = 26;

let initialized = false;

export function initCursorRibbon() {
  if (initialized || typeof document === "undefined") return;
  initialized = true;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  if (reducedMotion || coarsePointer) return;

  const canvas = document.createElement("canvas");
  canvas.id = "chemvibe-cursor-ribbon";
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100vw",
    height: "100vh",
    pointerEvents: "none",
    zIndex: "9999",
    mixBlendMode: "screen"
  });
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }

  let paletteIndex = 0;
  const strands = Array.from({ length: STRAND_COUNT }, (_, i) => ({
    offset: (i - (STRAND_COUNT - 1) / 2) * 5.5,
    points: []
  }));

  const pointer = {
    x: window.innerWidth * 0.5,
    y: window.innerHeight * 0.5,
    active: false
  };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  window.addEventListener("resize", resize, { passive: true });

  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    },
    { passive: true }
  );

  document.addEventListener("click", () => {
    paletteIndex = (paletteIndex + 1) % PALETTES.length;
  });

  function frame() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const colors = PALETTES[paletteIndex];

    if (pointer.active) {
      const t = performance.now() * 0.004;
      for (let s = 0; s < STRAND_COUNT; s++) {
        const strand = strands[s];
        const wave = Math.sin(t + s * 0.9) * 8;
        strand.points.unshift({
          x: pointer.x + Math.cos(t + s) * strand.offset * 0.6,
          y: pointer.y + Math.sin(t + s) * strand.offset * 0.6 + wave
        });
        if (strand.points.length > TRAIL_LEN) strand.points.pop();

        if (strand.points.length > 1) {
          const grad = ctx.createLinearGradient(
            strand.points[0].x,
            strand.points[0].y,
            strand.points[strand.points.length - 1].x,
            strand.points[strand.points.length - 1].y
          );
          grad.addColorStop(0, colors[s % colors.length]);
          grad.addColorStop(1, "rgba(16, 26, 44, 0)");

          ctx.beginPath();
          ctx.strokeStyle = grad;
          ctx.lineWidth = Math.max(1.5, 5.5 - s * 0.7);
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.shadowColor = colors[s % colors.length];
          ctx.shadowBlur = 14;

          ctx.moveTo(strand.points[0].x, strand.points[0].y);
          for (let i = 1; i < strand.points.length; i++) {
            ctx.lineTo(strand.points[i].x, strand.points[i].y);
          }
          ctx.stroke();
        }
      }
    }

    ctx.shadowBlur = 0;
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
