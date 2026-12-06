import { useEffect, useRef } from "react";

type Dot = {
  bx: number;
  by: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  tint: string;
  baseAlpha: number;
  pulseBoost: number;
};

type Pulse = {
  cx: number;
  cy: number;
  radius: number;
  maxRadius: number;
  alpha: number;
};

export function MicroDotBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let dots: Dot[] = [];
    const pulses: Pulse[] = [];
    const pointer = { x: -9999, y: -9999, active: false };
    let rafId = 0;
    let running = false;

    const TINTS = [
      "20, 23, 31",
      "20, 23, 31",
      "20, 23, 31",
      "90, 75, 242",
      "23, 145, 95",
    ];

    function buildGrid() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (!canvas) return;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const spacing = width < 768 ? 30 : 28;
      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;
      const nextDots: Dot[] = [];

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          // Subtle QR-module deterministic scatter so grid looks engineered
          const hash = ((r * 73856093) ^ (c * 19349663)) >>> 0;
          if (hash % 11 === 0) continue;
          const bx = c * spacing + spacing * 0.5;
          const by = r * spacing + spacing * 0.5;
          const tint = TINTS[hash % TINTS.length];
          const isAccent = tint !== "20, 23, 31";
          nextDots.push({
            bx,
            by,
            x: bx,
            y: by,
            vx: 0,
            vy: 0,
            size: isAccent ? 2.2 : 1.7,
            tint,
            baseAlpha: isAccent ? 0.14 : 0.085,
            pulseBoost: 0,
          });
        }
      }
      dots = nextDots;
    }

    function drawStatic() {
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (reducedMotion) {
        // Under reduced-motion, interactive canvas loop is disabled; draw faint resting dots once
        for (let i = 0; i < dots.length; i += 1) {
          const d = dots[i];
          ctx.fillStyle = `rgba(${d.tint}, ${(d.baseAlpha * 0.65).toFixed(3)})`;
          ctx.fillRect(d.bx - d.size * 0.5, d.by - d.size * 0.5, d.size, d.size);
        }
        return;
      }
      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];
        const alpha = Math.min(0.45, d.baseAlpha + d.pulseBoost * 0.24);
        const sz = d.size + d.pulseBoost * 1.4;
        ctx.fillStyle = `rgba(${d.tint}, ${alpha.toFixed(3)})`;
        ctx.fillRect(d.x - sz * 0.5, d.y - sz * 0.5, sz, sz);
      }
    }

    function tick() {
      rafId = 0;
      if (reducedMotion || document.hidden) {
        running = false;
        return;
      }

      let activeWork = false;

      for (let p = pulses.length - 1; p >= 0; p -= 1) {
        const pulse = pulses[p];
        pulse.radius += 11;
        pulse.alpha *= 0.94;
        if (pulse.radius >= pulse.maxRadius || pulse.alpha < 0.01) {
          pulses.splice(p, 1);
        } else {
          activeWork = true;
        }
      }

      const repelRadius = 115;
      const repelRadiusSq = repelRadius * repelRadius;

      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];
        let fx = 0;
        let fy = 0;

        if (pointer.active) {
          const dx = d.x - pointer.x;
          const dy = d.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq > 0.1 && distSq < repelRadiusSq) {
            const dist = Math.sqrt(distSq);
            const force = (1 - dist / repelRadius) * 5.2;
            fx += (dx / dist) * force;
            fy += (dy / dist) * force;
            d.pulseBoost = Math.max(d.pulseBoost, (1 - dist / repelRadius) * 0.55);
          }
        }

        for (let p = 0; p < pulses.length; p += 1) {
          const pulse = pulses[p];
          const dx = d.bx - pulse.cx;
          const dy = d.by - pulse.cy;
          const dist = Math.hypot(dx, dy);
          const band = Math.abs(dist - pulse.radius);
          if (band < 46 && dist > 1) {
            const wave = (1 - band / 46) * pulse.alpha;
            fx += (dx / dist) * wave * 8.5;
            fy += (dy / dist) * wave * 8.5;
            d.pulseBoost = Math.max(d.pulseBoost, wave);
          }
        }

        // Critically damped return to anchor (no overshoot bounce)
        const returnX = (d.bx - d.x) * 0.14;
        const returnY = (d.by - d.y) * 0.14;
        d.vx = (d.vx + fx + returnX) * 0.72;
        d.vy = (d.vy + fy + returnY) * 0.72;
        d.x += d.vx;
        d.y += d.vy;
        d.pulseBoost *= 0.88;

        if (
          Math.abs(d.x - d.bx) > 0.08 ||
          Math.abs(d.y - d.by) > 0.08 ||
          Math.abs(d.vx) > 0.04 ||
          Math.abs(d.vy) > 0.04 ||
          d.pulseBoost > 0.015
        ) {
          activeWork = true;
        } else {
          d.x = d.bx;
          d.y = d.by;
          d.vx = 0;
          d.vy = 0;
          d.pulseBoost = 0;
        }
      }

      drawStatic();

      if (activeWork || pointer.active || pulses.length > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        running = false;
      }
    }

    function ensureRunning() {
      if (reducedMotion || document.hidden || running) return;
      running = true;
      rafId = window.requestAnimationFrame(tick);
    }

    function onPointerMove(event: PointerEvent) {
      if (reducedMotion) return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = true;
      ensureRunning();
    }

    function onPointerLeave() {
      pointer.active = false;
      ensureRunning();
    }

    function onPointerDown(event: PointerEvent) {
      if (reducedMotion) return;
      pulses.push({
        cx: event.clientX,
        cy: event.clientY,
        radius: 6,
        maxRadius: Math.min(420, Math.max(240, window.innerWidth * 0.28)),
        alpha: 0.9,
      });
      if (pulses.length > 4) pulses.shift();
      ensureRunning();
    }

    function onResize() {
      buildGrid();
      drawStatic();
    }

    function onMotionChange(event: MediaQueryListEvent) {
      reducedMotion = event.matches;
      if (reducedMotion && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        running = false;
      }
      drawStatic();
    }

    function onVisibilityChange() {
      if (document.hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        running = false;
      }
    }

    buildGrid();
    drawStatic();

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerout", onPointerLeave, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    motionQuery.addEventListener("change", onMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerout", onPointerLeave);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="q-microdot-bg"
      aria-hidden="true"
    />
  );
}
