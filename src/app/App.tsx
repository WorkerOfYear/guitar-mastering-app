import { Suspense, lazy, useEffect, useState, type ComponentType } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { LazyMotion, MotionConfig, m } from "motion/react";
import { ChevronLeft } from "lucide-react";
import { tg } from "./telegram";
import { loadSamples } from "@/audio/clicks";
import { BeatFlash } from "@/components/metronome/MetronomePanel";
import { Button } from "@/components/ui";
import { Toaster } from "@/components/ui/sonner";
import { TodayPage } from "@/features/today/TodayPage";
import { BottomNav, SECTION_ROOTS, SectionsMenu, isPlayScreen } from "./Nav";
import { Backdrop } from "./Backdrop";
import { LoginPage } from "./LoginPage";
import { signedIn, useAuth } from "@/store/auth";
import { cn } from "@/lib/utils";

/** Loads every screen's code; see usePagesAhead. */
const pageLoads: (() => Promise<unknown>)[] = [];

/**
 * Everything but the home screen is loaded apart from it, so the app opens fast inside Telegram.
 * A screen already loaded shows in the same frame: React.lazy alone would still leave it blank for a moment.
 */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => {
  let ready: ComponentType | null = null;
  const get = () => load().then((m) => (ready = m[name]));
  const Lazy = lazy(() => get().then((c) => ({ default: c })));
  pageLoads.push(get);
  return function Page() {
    // Chosen once: changing it later would rebuild the screen and lose what is typed there.
    const [Screen] = useState<ComponentType>(() => ready ?? (Lazy as unknown as ComponentType));
    return <Screen />;
  };
};
const LibraryPage = page(() => import("@/features/library/LibraryPage"), "LibraryPage");
const ItemPage = page(() => import("@/features/library/ItemPage"), "ItemPage");
const NewItemPage = page(() => import("@/features/library/NewItemPage"), "NewItemPage");
const TheoryPage = page(() => import("@/features/theory/TheoryPage"), "TheoryPage");
const ProgressPage = page(() => import("@/features/progress/ProgressPage"), "ProgressPage");
const SettingsPage = page(() => import("@/features/settings/SettingsPage"), "SettingsPage");
const PlanBuilderPage = page(() => import("@/features/settings/PlanBuilderPage"), "PlanBuilderPage");
const PlanEditorPage = page(() => import("@/features/settings/PlanBuilderPage"), "PlanEditorPage");
const MetronomePage = page(() => import("@/features/metronome/MetronomePage"), "MetronomePage");
const ImprovPage = page(() => import("@/features/improv/ImprovPage"), "ImprovPage");
const SessionPage = page(() => import("@/features/session/SessionPage"), "SessionPage");
const FreePage = page(() => import("@/features/session/FreePage"), "FreePage");

// Section roots (bottom bar / "Разделы" menu) have no back button.
const TAB_ROOTS = SECTION_ROOTS;

/** Telegram's native back button for screens that are not tab roots. */
function TelegramBack() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!tg) return;
    const back = () => navigate(-1);
    if (TAB_ROOTS.includes(location.pathname) || isPlayScreen(location.pathname)) tg.BackButton.hide();
    else tg.BackButton.show();
    tg.BackButton.onClick(back);
    return () => tg?.BackButton.offClick(back);
  }, [location.pathname, navigate]);
  return null;
}

/** In a normal browser: "← Назад" on every screen except home and the session (Telegram has its own button). */
function BackButton() {
  const location = useLocation();
  const navigate = useNavigate();
  if (tg || TAB_ROOTS.includes(location.pathname) || isPlayScreen(location.pathname)) return null;
  // Opened by a direct link there is no history to go back to — go home instead.
  const back = () => (location.key === "default" ? navigate("/") : navigate(-1));
  return (
    // Same height and line as page titles' row (pt-2, 44px), so it lines up with the sections menu.
    // A settings category on a wide screen sits next to the categories' menu: no «Назад» needed there.
    <Button
      variant="ghost"
      size="sm"
      onClick={back}
      className={cn("-ml-2 mb-1 mt-2 h-11 gap-0.5 pl-1.5", isSettingsCategory(location.pathname) && "md:hidden")}
    >
      <ChevronLeft />
      Назад
    </Button>
  );
}

/** Bot buttons open the app with ?page=theory etc. */
function StartPage() {
  const page = new URLSearchParams(window.location.search).get("page");
  return page && TAB_ROOTS.includes(`/${page}`) ? <Navigate to={`/${page}`} replace /> : <TodayPage />;
}

/** A settings category (not the plan builder) is that page's own path: true for "/settings/look". */
const isSettingsCategory = (path: string) => /^\/settings\/(?!plan(\/|$))/.test(path);

/**
 * What the page fade is keyed on: a new key rebuilds the page and fades it in.
 * Settings categories share one, so switching between them changes only the content, without a flash.
 */
const pageKey = (path: string) => (isSettingsCategory(path) ? "/settings" : path);

/** Once the first screen has settled, gets the metronome's clicks ready and loads the others one by one, so that neither waits when asked for. */
function usePagesAhead() {
  useEffect(() => {
    let off = false;
    const timer = window.setTimeout(async () => {
      void loadSamples();
      for (const get of pageLoads) {
        if (off) return;
        // No network: the screen is loaded when it is opened, as before.
        await get().catch(() => {});
      }
    }, 1000);
    return () => {
      off = true;
      window.clearTimeout(timer);
    };
  }, []);
}

const motionFeatures = () => import("./motionFeatures").then((r) => r.default);

function Shell() {
  const location = useLocation();
  usePagesAhead();
  return (
    <LazyMotion features={motionFeatures} strict>
      <MotionConfig reducedMotion="user">
        <Backdrop />
        <TelegramBack />
        <main
          className={`relative mx-auto max-w-3xl px-4 pt-[max(env(safe-area-inset-top),0.5rem)] ${isPlayScreen(location.pathname) ? "pb-10" : "pb-28 md:pb-10"}`}
        >
          {/* Wide screens: the sections menu always in the same spot, top right, on every screen (page titles leave room for it). */}
          {!isPlayScreen(location.pathname) && (
            <div className="absolute right-4 top-[calc(max(env(safe-area-inset-top),0.5rem)+0.5rem)] z-10 hidden md:block">
              <SectionsMenu />
            </div>
          )}
          <BackButton />
          {/* Opacity only: a transform here would break position: fixed inside the pages. */}
          <m.div key={pageKey(location.pathname)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, ease: "easeOut" }}>
            <Suspense fallback={null}>
              <Routes location={location}>
                <Route path="/" element={<StartPage />} />
                <Route path="/library" element={<LibraryPage />} />
                <Route path="/library/new" element={<NewItemPage />} />
                <Route path="/library/:id" element={<ItemPage />} />
                <Route path="/theory" element={<TheoryPage />} />
                <Route path="/progress" element={<ProgressPage />} />
                <Route path="/settings/:section?" element={<SettingsPage />} />
                <Route path="/settings/plan" element={<PlanBuilderPage />} />
                <Route path="/settings/plan/:id" element={<PlanEditorPage />} />
                <Route path="/metronome" element={<MetronomePage />} />
                <Route path="/improv" element={<ImprovPage />} />
                <Route path="/session" element={<SessionPage />} />
                <Route path="/free" element={<FreePage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </m.div>
        </main>
        <BottomNav />
        <BeatFlash />
        <Toaster />
      </MotionConfig>
    </LazyMotion>
  );
}

export function App() {
  // The library lives on the owner's server: a website signs in with the password first (Telegram signs in by itself).
  const authed = useAuth(signedIn);
  if (!authed)
    return (
      <>
        <Backdrop />
        <LoginPage />
        <Toaster />
      </>
    );
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  );
}
