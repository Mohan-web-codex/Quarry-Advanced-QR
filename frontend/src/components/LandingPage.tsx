import { useEffect, useRef, useState } from "react";
import { defaultStyleConfig, type StylePresetConfig } from "../api";
import { renderComposite } from "../qr-render";
import { BrandLogo, Icon } from "./Icons";

type HeroType = {
  key: string;
  label: string;
  dotColor: string;
  fg: string;
  dotStyle: StylePresetConfig["dotStyle"];
  text: string;
};

const HERO_TYPES: HeroType[] = [
  {
    key: "website",
    label: "Website",
    dotColor: "#ffe97a",
    fg: "#14171f",
    dotStyle: "rounded",
    text: "https://quarry.app/q/hello",
  },
  {
    key: "contact",
    label: "Contact",
    dotColor: "#e0daff",
    fg: "#5a4bf2",
    dotStyle: "dot",
    text: "BEGIN:VCARD\nVERSION:3.0\nFN:Aisha Khan\nORG:Cafe Luna\nEND:VCARD",
  },
  {
    key: "media",
    label: "Media",
    dotColor: "#ffd5c9",
    fg: "#c2410c",
    dotStyle: "rounded",
    text: "https://quarry.app/q/menu-pdf",
  },
  {
    key: "multilink",
    label: "Multi-Link",
    dotColor: "#c4efe0",
    fg: "#0f766e",
    dotStyle: "square",
    text: "https://quarry.app/q/bio-links",
  },
];

function createDemoLandscapeCanvas(): HTMLImageElement {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 320;
  const ctx = c.getContext("2d");
  const img = new Image();
  if (!ctx) return img;

  const grad = ctx.createLinearGradient(0, 0, 0, 320);
  grad.addColorStop(0, "#7fa8ff");
  grad.addColorStop(0.55, "#ffd0a8");
  grad.addColorStop(1, "#ff9a8b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 320, 320);

  ctx.fillStyle = "#fff3b0";
  ctx.beginPath();
  ctx.arc(215, 112, 46, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#3b4a8a";
  ctx.beginPath();
  ctx.moveTo(0, 320);
  ctx.lineTo(0, 210);
  ctx.quadraticCurveTo(85, 140, 170, 220);
  ctx.quadraticCurveTo(245, 170, 320, 225);
  ctx.lineTo(320, 320);
  ctx.fill();

  ctx.fillStyle = "#1f2a55";
  ctx.beginPath();
  ctx.moveTo(0, 320);
  ctx.lineTo(0, 265);
  ctx.quadraticCurveTo(130, 215, 320, 274);
  ctx.lineTo(320, 320);
  ctx.fill();

  img.src = c.toDataURL("image/png");
  return img;
}

export function LandingPage({
  onOpenStudio,
  onNavigate,
}: {
  onOpenStudio: (prefillUrl?: string) => void;
  onNavigate: (view: "studio" | "templates" | "bulk" | "analytics" | "developers") => void;
}) {
  const [heroUrl, setHeroUrl] = useState("https://quarry.app/hello");
  const [heroIndex, setHeroIndex] = useState(0);
  const [userPicked, setUserPicked] = useState(false);
  const [morphing, setMorphing] = useState(false);

  const heroCanvasRef = useRef<HTMLCanvasElement>(null);
  const r1CanvasRef = useRef<HTMLCanvasElement>(null);
  const r2PhotoRef = useRef<HTMLCanvasElement>(null);
  const r2QrRef = useRef<HTMLCanvasElement>(null);
  const r4CanvasARef = useRef<HTMLCanvasElement>(null);
  const r4CanvasBRef = useRef<HTMLCanvasElement>(null);
  const r4CanvasCRef = useRef<HTMLCanvasElement>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const pillRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const listener = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  // Draw Hero QR
  useEffect(() => {
    const canvas = heroCanvasRef.current;
    if (!canvas) return;
    const item = HERO_TYPES[heroIndex];
    const value =
      heroIndex === 0 ? heroUrl.trim() || "https://quarry.app/hello" : item.text;
    renderComposite(
      canvas,
      value,
      null,
      0.22,
      1,
      { x: 0, y: 0 },
      false,
      "",
      false,
      {
        ...defaultStyleConfig,
        darkColor: item.fg,
        lightColor: "#ffffff",
        dotStyle: item.dotStyle,
      },
      360,
    );
  }, [heroIndex, heroUrl]);

  // Smooth orbital pill positioning & auto-cycle (respects reduced motion)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    function layoutOrbit(angleOffset: number) {
      if (!stage) return;
      if (window.innerWidth <= 768) {
        pillRefs.current.forEach((pill) => {
          if (!pill) return;
          pill.style.transform = "";
          pill.style.zIndex = "";
          pill.style.opacity = "";
        });
        return;
      }
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const rx = Math.min(w * 0.44, 285);
      const ry = h * 0.34;
      pillRefs.current.forEach((pill, i) => {
        if (!pill) return;
        const a = angleOffset + (i * Math.PI) / 2;
        const x = Math.cos(a) * rx;
        const y = Math.sin(a) * ry;
        const z = (Math.sin(a) + 1) / 2;
        pill.style.transform = `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px)) scale(${(0.92 + 0.12 * z).toFixed(3)})`;
        pill.style.zIndex = z > 0.55 ? "4" : "1";
        pill.style.opacity = (0.76 + 0.24 * z).toFixed(2);
      });
    }

    layoutOrbit(0);
    const onResize = () => layoutOrbit(0);
    window.addEventListener("resize", onResize, { passive: true });
    if (reducedMotion) return () => window.removeEventListener("resize", onResize);

    let rafId = 0;
    let rot = 0;
    let prev = performance.now();
    let lastSwitch = prev;

    const frame = (now: number) => {
      const dt = Math.min(now - prev, 50);
      prev = now;
      if (!document.hidden) {
        rot += dt * 0.00038;
        layoutOrbit(rot);
        if (!userPicked && now - lastSwitch > 3800) {
          lastSwitch = now;
          setMorphing(true);
          window.setTimeout(() => setMorphing(false), 320);
          setHeroIndex((idx) => (idx + 1) % HERO_TYPES.length);
        }
      }
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.removeEventListener("resize", onResize);
      window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, userPicked]);

  // Draw feature showcase canvases
  useEffect(() => {
    if (r1CanvasRef.current) {
      renderComposite(
        r1CanvasRef.current,
        "https://quarry.app/q/menu",
        null,
        0.22,
        1,
        { x: 0, y: 0 },
        false,
        "",
        false,
        { ...defaultStyleConfig, darkColor: "#14171f", dotStyle: "rounded" },
        240,
      );
    }

    const landscape = createDemoLandscapeCanvas();
    landscape.onload = () => {
      if (r2PhotoRef.current) {
        const ctx = r2PhotoRef.current.getContext("2d");
        if (ctx) {
          r2PhotoRef.current.width = 300;
          r2PhotoRef.current.height = 300;
          ctx.drawImage(landscape, 0, 0, 300, 300);
        }
      }
      if (r2QrRef.current) {
        renderComposite(
          r2QrRef.current,
          "https://quarry.app/q/photo-qr",
          landscape,
          0.3,
          1,
          { x: 0, y: 0 },
          false,
          "",
          false,
          {
            ...defaultStyleConfig,
            darkColor: "#14171f",
            dotStyle: "rounded",
            imageMode: "form",
            pixelColor: { veilOpacity: 0.62, darkMultiplier: 0.28 },
          },
          300,
        );
      }
    };

    const bulkSpecs: Array<[HTMLCanvasElement | null, string, string]> = [
      [r4CanvasARef.current, "https://quarry.app/q/spring", "#14171f"],
      [r4CanvasBRef.current, "https://quarry.app/q/menu", "#5a4bf2"],
      [r4CanvasCRef.current, "https://quarry.app/q/rsvp", "#0f766e"],
    ];
    bulkSpecs.forEach(([canvas, url, fg]) => {
      if (!canvas) return;
      renderComposite(
        canvas,
        url,
        null,
        0.22,
        1,
        { x: 0, y: 0 },
        false,
        "",
        false,
        { ...defaultStyleConfig, darkColor: fg, dotStyle: "square" },
        140,
      );
    });
  }, []);

  // Scroll-reveal IntersectionObserver for editorial rows
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(".q-reveal"));
    if (reducedMotion || !("IntersectionObserver" in window)) {
      nodes.forEach((n) => n.classList.add("q-in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("q-in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14 },
    );
    nodes.forEach((node) => io.observe(node));
    return () => io.disconnect();
  }, [reducedMotion]);

  function selectHeroType(index: number) {
    setUserPicked(true);
    if (index === heroIndex) return;
    setMorphing(true);
    window.setTimeout(() => setMorphing(false), reducedMotion ? 0 : 280);
    setHeroIndex(index);
  }

  const activeHero = HERO_TYPES[heroIndex];
  const headlineWords = "Every link, file and contact, ready to scan.".split(" ");

  return (
    <div className="q-landing">
      <header className="q-topnav">
        <div className="q-wrap q-nb">
          <BrandLogo
            onClick={() =>
              window.scrollTo({
                top: 0,
                behavior: reducedMotion ? "auto" : "smooth",
              })
            }
          />
          <nav className="q-nl" aria-label="Landing navigation">
            <a href="#features">Features</a>
            <a
              href="/studio"
              onClick={(e) => {
                e.preventDefault();
                onOpenStudio();
              }}
            >
              Studio
            </a>
            <a
              href="/templates"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("templates");
              }}
            >
              Templates
            </a>
            <a
              href="/developers"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("developers");
              }}
            >
              API
            </a>
          </nav>
          <button
            type="button"
            className="q-btn q-btn-pri"
            onClick={() => onOpenStudio()}
          >
            Open Studio
          </button>
        </div>
      </header>

      <section className="q-wrap q-hero">
        <div className="q-hl">
          <span className="q-pill">
            <span className="q-pill-ic">
              <Icon name="spark" size={13} />
            </span>
            Free and open — no account, ever
          </span>
          <h1 className="q-hero-h1">
            {headlineWords.map((word, idx) => (
              <span key={`${word}-${idx}`}>
                <span className="q-word">
                  <i style={{ "--wi": idx } as React.CSSProperties}>{word}</i>
                </span>
                {idx < headlineWords.length - 1 ? " " : ""}
              </span>
            ))}
          </h1>
          <p className="q-lead">
            Shorten links, host PDFs and photos, build multi-link bio pages and
            visiting cards, then style a QR code that still scans.
          </p>
          <div className="q-row">
            <button
              type="button"
              className="q-btn q-btn-pri q-btn-lg"
              onClick={() => onOpenStudio()}
            >
              <span>Launch Studio — No Login Required</span>
              <Icon name="arrow" className="q-ic-ar" />
            </button>
            <a className="q-btn q-btn-lg" href="#features">
              See how it works
            </a>
          </div>
          <div className="q-proof">
            <div>
              <b>5</b>
              <span>QR types</span>
            </div>
            <div>
              <b>Level H</b>
              <span>error correction</span>
            </div>
            <div>
              <b>0</b>
              <span>sign-ups</span>
            </div>
          </div>
        </div>

        <div className="q-stage" ref={stageRef}>
          <div className="q-aura" aria-hidden="true" />
          <div className="q-orb" aria-label="Supported QR types">
            {HERO_TYPES.map((item, index) => (
              <button
                key={item.key}
                ref={(el) => {
                  pillRefs.current[index] = el;
                }}
                type="button"
                className={`q-op ${index === heroIndex ? "on" : ""}`}
                onClick={() => selectHeroType(index)}
                onMouseEnter={() => selectHeroType(index)}
              >
                <span
                  className="q-op-dot"
                  style={{ backgroundColor: item.dotColor }}
                />
                {item.label}
              </button>
            ))}
          </div>

          <div className="q-hero-card-wrap">
            <div className="q-qcard">
              <div className="q-qcard-head">
                <span className="q-scb q-scb-ok">100 · Excellent</span>
                <span className="q-slug-pill">quarry.app/q/hello</span>
              </div>
              <div className={`q-hqw ${morphing ? "q-morph" : ""}`}>
                <canvas
                  ref={heroCanvasRef}
                  width={360}
                  height={360}
                  aria-label={`Live ${activeHero.label} QR preview`}
                />
              </div>
              <div className="q-qrow2">
                <b>{activeHero.label}</b>
                <span>Scans clean</span>
              </div>
            </div>
          </div>

          <form
            className="q-hin"
            onSubmit={(event) => {
              event.preventDefault();
              onOpenStudio(heroUrl.trim());
            }}
          >
            <input
              type="url"
              value={heroUrl}
              onChange={(event) => {
                setHeroUrl(event.target.value);
                setUserPicked(true);
                if (heroIndex !== 0) setHeroIndex(0);
              }}
              aria-label="Link to encode"
              placeholder="https://your-site.com"
            />
            <button type="submit" className="q-btn q-btn-pri">
              Open in Studio
            </button>
          </form>
        </div>
      </section>

      <section className="q-band q-wrap" id="features">
        <div className="q-band-head q-reveal">
          <h2>Five capabilities built into the Studio</h2>
          <p className="q-band-sub">
            Nothing to install and no paywall. Every tool below lives right inside
            your browser workspace.
          </p>
        </div>

        <div className="q-editorial-rows">
          {/* Row 1: Card Left / Text Right — Dynamic URL Morph */}
          <article className="q-ed-row q-reveal">
            <div className="q-ed-card q-ed-bu q-f1">
              <div className="q-viz">
                <canvas ref={r1CanvasRef} width={240} height={240} />
                <div className="q-url-morph">
                  <span className="od">cafeluna.com/menu</span>
                  <span className="nw">cafeluna.com/winter-menu</span>
                </div>
                <span className="q-okc">Updated</span>
              </div>
            </div>
            <div className="q-ed-copy">
              <h3>Change it after printing</h3>
              <p>
                The QR printed on your table tent or poster stays identical. Swap
                its destination link, add weekday redirect schedules, or lock
                access with a PIN anytime.
              </p>
              <button
                type="button"
                className="q-btn"
                onClick={() => onOpenStudio()}
              >
                Try dynamic URLs
                <Icon name="arrow" size={16} className="q-ic-ar" />
              </button>
            </div>
          </article>

          {/* Row 2: Text Left / Card Right — Photo Blend & Form-a-QR */}
          <article className="q-ed-row q-ed-row-flip q-reveal">
            <div className="q-ed-copy">
              <h3>Turn a photo into the code</h3>
              <p>
                Crop and blend artwork inside a locked 4×4 safe zone, or switch
                to Form-a-QR Pixel-Color mode so the whole picture becomes a
                scannable matrix with live contrast checks.
              </p>
              <button
                type="button"
                className="q-btn"
                onClick={() => onOpenStudio()}
              >
                Open Image Studio
                <Icon name="arrow" size={16} className="q-ic-ar" />
              </button>
            </div>
            <div className="q-ed-card q-ed-li q-f2">
              <div className="q-viz">
                <canvas ref={r2PhotoRef} width={300} height={300} />
                <canvas
                  ref={r2QrRef}
                  className="q-fq"
                  width={300}
                  height={300}
                />
              </div>
            </div>
          </article>

          {/* Row 3: Card Left / Text Right — Digital Visiting Card */}
          <article className="q-ed-row q-reveal">
            <div className="q-ed-card q-ed-pe q-f3">
              <div className="q-viz">
                <div className="q-mc">
                  <div className="q-av">AK</div>
                  <b>Aisha Khan</b>
                  <span>Designer · Café Luna</span>
                  <div className="q-mb">
                    <em>Save</em>
                    <em>Call</em>
                  </div>
                </div>
              </div>
            </div>
            <div className="q-ed-copy">
              <h3>Digital visiting cards</h3>
              <p>
                Crop a circular headshot, preview your phone contact card live,
                and export vCard 3.0 QR codes or downloadable .vcf cards in one
                scan.
              </p>
              <button
                type="button"
                className="q-btn"
                onClick={() => onOpenStudio()}
              >
                Build a visiting card
                <Icon name="arrow" size={16} className="q-ic-ar" />
              </button>
            </div>
          </article>

          {/* Row 4: Text Left / Card Right — Bulk CSV to ZIP */}
          <article className="q-ed-row q-ed-row-flip q-reveal">
            <div className="q-ed-copy">
              <h3>Bulk spreadsheets to ZIP</h3>
              <p>
                Drop a CSV or Excel workbook, validate URLs and custom slugs in
                an inline table, apply one brand preset, and download PNG or SVG
                QR files in a single ZIP archive.
              </p>
              <button
                type="button"
                className="q-btn"
                onClick={() => onNavigate("bulk")}
              >
                Open Bulk Generator
                <Icon name="arrow" size={16} className="q-ic-ar" />
              </button>
            </div>
            <div className="q-ed-card q-ed-mi q-f4">
              <div className="q-viz">
                <canvas ref={r4CanvasARef} width={140} height={140} />
                <canvas ref={r4CanvasBRef} width={140} height={140} />
                <canvas ref={r4CanvasCRef} width={140} height={140} />
                <span className="q-zip">quarry-bulk.zip · 48 codes</span>
              </div>
            </div>
          </article>

          {/* Row 5: Card Left / Text Right — Analytics Chart & Devices */}
          <article className="q-ed-row q-reveal">
            <div className="q-ed-card q-ed-dark q-f5">
              <div className="q-viz">
                <svg viewBox="0 0 200 70" preserveAspectRatio="none" aria-hidden="true">
                  <path
                    className="q-sl"
                    pathLength={1}
                    d="M0 56 L25 48 L50 52 L75 34 L100 40 L125 22 L150 28 L175 10 L200 14"
                    fill="none"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    className="q-sh"
                    pathLength={1}
                    d="M0 56 L25 48 L50 52 L75 34 L100 40 L125 22 L150 28 L175 10 L200 14"
                    fill="none"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <div className="q-dv">
                  <span>iOS</span>
                  <s>
                    <i style={{ "--w": "46%" } as React.CSSProperties} />
                  </s>
                  <span className="q-tn">46%</span>
                </div>
                <div className="q-dv">
                  <span>Android</span>
                  <s>
                    <i style={{ "--w": "41%" } as React.CSSProperties} />
                  </s>
                  <span className="q-tn">41%</span>
                </div>
              </div>
            </div>
            <div className="q-ed-copy">
              <h3>See what gets scanned</h3>
              <p>
                Track scan trends over 7 or 14 days, deduplicated unique
                visitors, device platforms, and top cities across every hosted
                link.
              </p>
              <button
                type="button"
                className="q-btn"
                onClick={() => onNavigate("analytics")}
              >
                Explore Analytics
                <Icon name="arrow" size={16} className="q-ic-ar" />
              </button>
            </div>
          </article>
        </div>
      </section>

      <section className="q-foot q-wrap q-reveal">
        <h2>Your first code takes under a minute</h2>
        <p>Zero sign-ups. Everything works right in your browser.</p>
        <div className="q-row q-foot-actions">
          <button
            type="button"
            className="q-btn q-btn-pri q-btn-lg"
            onClick={() => onOpenStudio()}
          >
            Launch Studio — No Login Required
          </button>
        </div>
      </section>
    </div>
  );
}
