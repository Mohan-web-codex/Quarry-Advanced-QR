import type { SVGProps } from "react";

export function QuarryLogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 34 34"
      aria-hidden="true"
      className="q-logo-mark"
    >
      <rect width="34" height="34" rx="11" fill="#14171f" />
      <g fill="none" stroke="#ffe97a" strokeWidth="2.4">
        <rect x="7" y="7" width="8" height="8" rx="2.5" />
        <rect x="19" y="7" width="8" height="8" rx="2.5" />
        <rect x="7" y="19" width="8" height="8" rx="2.5" />
      </g>
      <circle cx="23" cy="23" r="3.2" fill="#ffe97a" />
    </svg>
  );
}

export function BrandLogo({
  compact = false,
  onClick,
}: {
  compact?: boolean;
  onClick?: () => void;
}) {
  return (
    <a
      className={`q-logo ${compact ? "q-logo-compact" : ""}`}
      href="/"
      onClick={(event) => {
        if (onClick) {
          event.preventDefault();
          onClick();
        }
      }}
    >
      <QuarryLogoMark size={compact ? 28 : 34} />
      <span>Quarry</span>
    </a>
  );
}

export type NavIconName = "studio" | "templates" | "bulk" | "analytics" | "api";

export function NavIcon({
  name,
  className = "",
}: {
  name: NavIconName;
  className?: string;
}) {
  const props: SVGProps<SVGSVGElement> = {
    viewBox: "0 0 24 24",
    className: `q-ic q-ni ${className}`.trim(),
    "aria-hidden": true,
  };

  if (name === "studio") {
    return (
      <svg {...props}>
        <rect className="ni-a" x="3" y="3" width="7" height="7" rx="2.2" />
        <rect className="ni-b" x="14" y="3" width="7" height="7" rx="2.2" />
        <rect className="ni-c" x="3" y="14" width="7" height="7" rx="2.2" />
        <path className="ni-d" d="M14 14h3v3h-3zM20 14h1M17 20v1M20 18v3" />
      </svg>
    );
  }
  if (name === "templates") {
    return (
      <svg {...props}>
        <rect className="ni-a" x="3" y="3" width="8" height="10" rx="2.2" />
        <rect className="ni-b" x="13" y="3" width="8" height="7" rx="2.2" />
        <rect className="ni-c" x="3" y="15" width="8" height="6" rx="2.2" />
        <rect className="ni-d" x="13" y="12" width="8" height="9" rx="2.2" />
      </svg>
    );
  }
  if (name === "bulk") {
    return (
      <svg {...props}>
        <path className="ni-l1" d="m12 3-9 4.5 9 4.5 9-4.5z" />
        <path className="ni-l2" d="m3 12 9 4.5 9-4.5" />
        <path className="ni-l3" d="m3 16.5 9 4.5 9-4.5" />
      </svg>
    );
  }
  if (name === "analytics") {
    return (
      <svg {...props}>
        <rect className="ni-r1" x="4" y="12" width="4" height="8" rx="1.5" />
        <rect className="ni-r2" x="10" y="5" width="4" height="15" rx="1.5" />
        <rect className="ni-r3" x="16" y="9" width="4" height="11" rx="1.5" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path className="ni-k1" d="m8 7-5 5 5 5" />
      <path className="ni-k2" d="m16 7 5 5-5 5" />
      <path d="m13.5 5-3 14" />
    </svg>
  );
}

export type IconName =
  | "arrow"
  | "arrowUp"
  | "arrowDown"
  | "check"
  | "chevron"
  | "copy"
  | "paste"
  | "download"
  | "save"
  | "file"
  | "grid"
  | "globe"
  | "image"
  | "lock"
  | "plus"
  | "scan"
  | "spark"
  | "upload"
  | "trash"
  | "refresh"
  | "external"
  | "card"
  | "chat"
  | "x";

export function Icon({
  name,
  size = 18,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const paths: Record<IconName, string> = {
    arrow: "M5 12h14M13 6l6 6-6 6",
    arrowUp: "M12 19V5m0 0-5 5m5-5 5 5",
    arrowDown: "M12 5v14m0 0-5-5m5 5 5-5",
    check: "m5 12 4 4L19 6",
    chevron: "m6 9 6 6 6-6",
    copy: "M8 8h11v11H8zM16 8V5H5v11h3",
    paste: "M9 4h6a1 1 0 0 1 1 1v2H8V5a1 1 0 0 1 1-1Zm-3 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-1M9 13h6M9 17h4",
    download: "M12 4v11m0 0-5-5m5 5 5-5M5 20h14",
    save: "M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1Z",
    file: "M6 3h8l4 4v14H6zM14 3v5h5",
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    globe:
      "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0 0c2.2-2.2 3.3-5.2 3.3-9S14.2 5.2 12 3c-2.2 2.2-3.3 5.2-3.3 9S9.8 18.8 12 21ZM3 12h18",
    image:
      "M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14H4zm0 11 4-4 3 3 2-2 5 5M9 8h.01",
    lock: "M7 11V8a5 5 0 0 1 10 0v3m-11 0h12v9H6z",
    plus: "M12 5v14M5 12h14",
    scan: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3",
    spark:
      "m12 3 1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4zM19 16l.6 2.4L22 19l-2.4.6L19 22l-.6-2.4L16 19l2.4-.6z",
    upload: "M12 16V4m0 0L7 9m5-5 5 5M5 20h14",
    trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
    refresh: "M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5",
    external: "M14 5h5v5M10 14 19 5M19 14v5H5V5h5",
    card: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm4 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-2 7c.5-1.5 3.5-1.5 4 0M13 10h5M13 14h4",
    chat: "M4 5h16v11H8l-4 4V5Z",
    x: "m6 6 12 12M18 6 6 18",
  };

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`q-ic ${className}`.trim()}
    >
      <path d={paths[name]} />
    </svg>
  );
}
