import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import type { DashboardQr } from "./api";
import { BrandLogo, NavIcon, type NavIconName } from "./components/Icons";
import { LandingPage } from "./components/LandingPage";
import { MicroDotBackground } from "./components/MicroDotBackground";
import {
  StudioView,
  type StudioIncomingSeed,
} from "./components/StudioView";
import type { QrTemplateItem } from "./templates";

const TemplatesView = lazy(() =>
  import("./components/TemplatesView").then((m) => ({ default: m.TemplatesView })),
);
const BulkGenerator = lazy(() =>
  import("./components/BulkGenerator").then((m) => ({ default: m.BulkGenerator })),
);
const AnalyticsPage = lazy(() =>
  import("./components/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })),
);
const DevelopersPage = lazy(() =>
  import("./components/DevelopersPage").then((m) => ({ default: m.DevelopersPage })),
);
const Viewer = lazy(() =>
  import("./components/Viewer").then((m) => ({ default: m.Viewer })),
);

type AppRoute =
  | "landing"
  | "studio"
  | "templates"
  | "bulk"
  | "analytics"
  | "developers";

type WorkspaceView = Exclude<AppRoute, "landing">;

const SIDEBAR_ITEMS: Array<{
  view: WorkspaceView;
  label: string;
  path: string;
  icon: NavIconName;
}> = [
  { view: "studio", label: "Studio", path: "/studio", icon: "studio" },
  {
    view: "templates",
    label: "Templates",
    path: "/templates",
    icon: "templates",
  },
  { view: "bulk", label: "Bulk", path: "/bulk", icon: "bulk" },
  {
    view: "analytics",
    label: "Analytics",
    path: "/analytics",
    icon: "analytics",
  },
  { view: "developers", label: "API", path: "/developers", icon: "api" },
];

function resolveRouteFromLocation(): {
  route: AppRoute;
  templatesTab: "templates" | "history";
} {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.replace(/^#/, "").toLowerCase();

  if (path === "/studio" || hash === "studio") {
    return { route: "studio", templatesTab: "templates" };
  }
  if (
    path === "/templates" ||
    hash === "templates"
  ) {
    return { route: "templates", templatesTab: "templates" };
  }
  if (
    path === "/qrs" ||
    path === "/folders" ||
    path === "/my-qrs" ||
    path === "/history" ||
    hash === "library" ||
    hash === "history"
  ) {
    return { route: "templates", templatesTab: "history" };
  }
  if (path === "/bulk" || hash === "bulk") {
    return { route: "bulk", templatesTab: "templates" };
  }
  if (path === "/analytics" || hash === "analytics") {
    return { route: "analytics", templatesTab: "templates" };
  }
  if (
    path === "/developers" ||
    path === "/api" ||
    hash === "developers" ||
    hash === "api"
  ) {
    return { route: "developers", templatesTab: "templates" };
  }
  return { route: "landing", templatesTab: "templates" };
}

function pathForRoute(route: AppRoute): string {
  if (route === "landing") return "/";
  const found = SIDEBAR_ITEMS.find((item) => item.view === route);
  return found ? found.path : "/studio";
}

function WorkspaceShell() {
  const initial = resolveRouteFromLocation();
  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [templatesTab, setTemplatesTab] = useState<"templates" | "history">(
    initial.templatesTab,
  );
  const [studioSeed, setStudioSeed] = useState<StudioIncomingSeed | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; text: string }>>([]);

  const showToast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((curr) => [...curr.slice(-2), { id, text }]);
    window.setTimeout(() => {
      setToasts((curr) => curr.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const navigate = useCallback(
    (next: AppRoute, opts?: { templatesTab?: "templates" | "history" }) => {
      setRoute(next);
      if (opts?.templatesTab) {
        setTemplatesTab(opts.templatesTab);
      } else if (next === "templates") {
        setTemplatesTab("templates");
      }
      const target = pathForRoute(next);
      if (window.location.pathname !== target || window.location.hash) {
        window.history.pushState({}, "", target);
      }
      window.scrollTo(0, 0);
    },
    [],
  );

  useEffect(() => {
    const sync = () => {
      const next = resolveRouteFromLocation();
      setRoute(next.route);
      setTemplatesTab(next.templatesTab);
    };
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  function openStudioWithUrl(prefillUrl?: string) {
    if (prefillUrl) {
      setStudioSeed({
        key: Date.now(),
        tab: "URL",
        url: prefillUrl,
      });
    }
    navigate("studio");
  }

  function handleUseTemplate(tpl: QrTemplateItem) {
    setStudioSeed({
      key: Date.now(),
      tab: tpl.suggestedMode || "URL",
      styleConfig: tpl.styleConfig,
      artworkKind: tpl.artworkKind,
    });
    navigate("studio");
    showToast(`Loaded "${tpl.name}" template`);
  }

  function handleEditFromHistory(qr: DashboardQr) {
    setStudioSeed({
      key: Date.now(),
      editingQr: qr,
    });
    navigate("studio");
    showToast(`Opened "${qr.title || qr.slug}" in Studio`);
  }

  return (
    <>
      <MicroDotBackground />
      <div className="q-root">
        {route === "landing" ? (
          <LandingPage
            onOpenStudio={openStudioWithUrl}
            onNavigate={(view) => navigate(view)}
          />
        ) : (
          <div className="q-app">
            <aside className="q-sb" aria-label="Workspace sidebar">
              <div className="q-sb-logo">
                <BrandLogo onClick={() => navigate("landing")} />
              </div>
              <nav className="q-sbn" aria-label="Main workspace navigation">
                {SIDEBAR_ITEMS.map((item) => (
                  <a
                    key={item.view}
                    href={item.path}
                    className={route === item.view ? "on" : ""}
                    onClick={(event) => {
                      event.preventDefault();
                      navigate(item.view);
                    }}
                  >
                    <NavIcon name={item.icon} />
                    <span>{item.label}</span>
                  </a>
                ))}
              </nav>
              <div className="q-sbf">
                <span className="q-sbf-pill">No login · Local owner token</span>
                <a
                  className="q-mut"
                  href="/"
                  onClick={(event) => {
                    event.preventDefault();
                    navigate("landing");
                  }}
                >
                  Back to landing page
                </a>
              </div>
            </aside>

            <main className="q-main">
              <Suspense
                fallback={
                  <div className="q-card q-empty">
                    <p className="q-mut">Loading workspace…</p>
                  </div>
                }
              >
                {route === "studio" && (
                  <StudioView
                    incomingSeed={studioSeed}
                    onOpenTemplates={() =>
                      navigate("templates", { templatesTab: "templates" })
                    }
                    onToast={showToast}
                  />
                )}
                {route === "templates" && (
                  <TemplatesView
                    key={templatesTab}
                    initialTab={templatesTab}
                    onUseTemplate={handleUseTemplate}
                    onEditInStudio={handleEditFromHistory}
                    onCreateQr={() => navigate("studio")}
                    onToast={showToast}
                  />
                )}
                {route === "bulk" && <BulkGenerator onToast={showToast} />}
                {route === "analytics" && (
                  <AnalyticsPage onCreateQr={() => navigate("studio")} />
                )}
                {route === "developers" && <DevelopersPage onToast={showToast} />}
              </Suspense>
            </main>
          </div>
        )}

        <div className="q-toasts" aria-live="polite">
          {toasts.map((t) => (
            <div className="q-ts" key={t.id}>
              {t.text}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function App() {
  const match = window.location.pathname.match(/^\/q\/([^/]+)$/);
  if (match) {
    return (
      <>
        <MicroDotBackground />
        <div className="q-root">
          <Suspense
            fallback={
              <main className="q-viewer-page">
                <div className="q-card q-viewer-card">
                  <p className="q-mut">Loading QR viewer…</p>
                </div>
              </main>
            }
          >
            <Viewer slug={decodeURIComponent(match[1])} />
          </Suspense>
        </div>
      </>
    );
  }
  return <WorkspaceShell />;
}
