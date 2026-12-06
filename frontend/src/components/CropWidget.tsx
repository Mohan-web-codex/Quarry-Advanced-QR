import { useCallback, useEffect, useRef, useState } from "react";

export function CropWidget({
  file,
  circle = false,
  onApply,
  onCancel,
}: {
  file: File;
  circle?: boolean;
  onApply: (canvas: HTMLCanvasElement, dataUrl: string) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const offsetRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    ox: number;
    oy: number;
  } | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const im = imageRef.current;
    if (!canvas || !im) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = 220;
    const scale = Math.max(size / im.width, size / im.height) * zoom;
    const maxX = Math.max(0, (im.width * scale - size) / 2);
    const maxY = Math.max(0, (im.height * scale - size) / 2);
    offsetRef.current.x = Math.max(-maxX, Math.min(maxX, offsetRef.current.x));
    offsetRef.current.y = Math.max(-maxY, Math.min(maxY, offsetRef.current.y));

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(
      im,
      size / 2 + offsetRef.current.x - (im.width * scale) / 2,
      size / 2 + offsetRef.current.y - (im.height * scale) / 2,
      im.width * scale,
      im.height * scale,
    );

    if (circle) {
      ctx.fillStyle = "rgba(20, 23, 31, 0.54)";
      ctx.beginPath();
      ctx.rect(0, 0, size, size);
      ctx.moveTo(size - 2, size / 2);
      ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2, true);
      ctx.fill("evenodd");
    }
  }, [zoom, circle]);

  const drawRef = useRef<() => void>(() => {});
  drawRef.current = draw;

  useEffect(() => {
    let cancelled = false;
    const reader = new FileReader();
    reader.onload = () => {
      if (cancelled) return;
      const next = new Image();
      next.onload = () => {
        if (cancelled) return;
        imageRef.current = next;
        offsetRef.current = { x: 0, y: 0 };
        setZoom(1);
        drawRef.current();
      };
      next.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const clearDrag = () => {
      dragRef.current = null;
    };
    window.addEventListener("blur", clearDrag);
    return () => window.removeEventListener("blur", clearDrag);
  }, []);

  function applyCrop() {
    const im = imageRef.current;
    if (!im) return;
    const out = document.createElement("canvas");
    out.width = 512;
    out.height = 512;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    const k = 512 / 220;
    const scale = Math.max(220 / im.width, 220 / im.height) * zoom * k;
    if (circle) {
      ctx.beginPath();
      ctx.arc(256, 256, 256, 0, Math.PI * 2);
      ctx.clip();
    }
    ctx.drawImage(
      im,
      256 + offsetRef.current.x * k - (im.width * scale) / 2,
      256 + offsetRef.current.y * k - (im.height * scale) / 2,
      im.width * scale,
      im.height * scale,
    );
    onApply(out, out.toDataURL("image/png"));
  }

  return (
    <div className="q-crop-box">
      <div className="q-crop-stage">
        <canvas
          ref={canvasRef}
          width={220}
          height={220}
          onPointerDown={(event) => {
            if (dragRef.current) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              ox: offsetRef.current.x,
              oy: offsetRef.current.y,
            };
          }}
          onPointerMove={(event) => {
            const d = dragRef.current;
            const canvas = canvasRef.current;
            if (!d || d.pointerId !== event.pointerId || !canvas) return;
            const k = 220 / Math.max(1, canvas.getBoundingClientRect().width);
            offsetRef.current.x = d.ox + (event.clientX - d.startX) * k;
            offsetRef.current.y = d.oy + (event.clientY - d.startY) * k;
            draw();
          }}
          onPointerUp={(event) => {
            if (dragRef.current?.pointerId === event.pointerId) {
              dragRef.current = null;
            }
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
          onLostPointerCapture={() => {
            dragRef.current = null;
          }}
          aria-label={circle ? "Drag to frame circular avatar" : "Drag to frame 1:1 square crop"}
        />
      </div>
      <div className="q-crop-controls">
        <label className="q-field-inline">
          <span>Zoom ({zoom.toFixed(1)}×)</span>
          <input
            type="range"
            min="1"
            max="4"
            step="0.05"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
        <div className="q-row">
          <button type="button" className="q-btn q-btn-sm q-btn-pri" onClick={applyCrop}>
            Apply crop
          </button>
          <button type="button" className="q-btn q-btn-sm" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
