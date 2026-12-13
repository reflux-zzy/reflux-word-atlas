import { PersonalLibrary } from "./pages/PersonalLibrary";
import { leaveReading } from "./store/readingSessions";
import { useEntryAutoplay } from "./lib/useEntryAutoplay";
import { BookOpen, ChevronLeft, ChevronRight, Compass, Github, Keyboard, MapPin, Moon, Search, Sun, User } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AtlasContext, useAtlas, useEntry } from "./atlas/context";
import { loadOpenAtlas, loadPrivateAtlas } from "./atlas/data";
import type { Atlas } from "./atlas/types";
import { REPO_URL, UPSTREAM_REPO_URL } from "./config";
import { closeWord, currentLocation, go, openExampleWord, openWord, returnToExample, useLocation, type Route } from "./lib/router";
import { AtlasPage } from "./pages/Atlas";
import { EthanLesson } from "./local/ngsl/EthanLesson";
import { migrateLegacyKnown } from "./local/ngsl/legacyKnown";
import { NgslPage } from "./local/ngsl/Ngsl";
import { About } from "./pages/About";
import { Learn } from "./pages/Learn";
import { Me } from "./pages/Me";
import { Onboarding } from "./pages/Onboarding";
import { Practice } from "./pages/Practice";
import { ReadingPreviewPage } from "./pages/ReadingPreview";
import { Today } from "./pages/Today";
import { cue } from "./lib/sound";
import { store, useStore } from "./store/store";
import { EntryView } from "./ui/EntryView";
import { AmbienceController, AmbiencePicker } from "./ui/Ambience";
import { Logo } from "./ui/Logo";
import { Palette } from "./ui/Palette";
import { Sheet } from "./ui/Sheet";
import { shouldShowSplash, Splash } from "./ui/Splash";
import { Toasts } from "./ui/Toast";
import { AutoProgressSync } from "./ui/ProgressSync";

const NAV: { page: Route["page"]; label: string; icon: typeof Compass }[] = [
  { page: "today", label: "今日", icon: Compass },
  { page: "atlas", label: "词库", icon: BookOpen },
  { page: "scenes", label: "材料", icon: MapPin },
  { page: "practice", label: "练习", icon: Keyboard },
  { page: "me", label: "我的", icon: User },
];

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0D1120" : "#F6F1E7");
  }, [theme]);
  return theme;
}

export default function App() {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [open, setOpen] = useState<Atlas | null>(null);
  const [priv, setPriv] = useState<Atlas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dataset = useStore((s) => s.settings.dataset);
  useTheme();

  useEffect(() => {
    loadOpenAtlas().then(
      (a) => {
        setOpen(a);
        if (import.meta.env.DEV) loadPrivateAtlas(a).then(setPriv, () => null);
      },
      (e: Error) => setError(e.message),
    );
  }, []);

  useEffect(() => {
    const next = dataset === "private" && priv ? priv : open;
    if (next && next !== atlas) {
      store.useDataset(next.id);
      migrateLegacyKnown(next.id, next.words);
      setAtlas(next);
    }
  }, [dataset, open, priv, atlas]);

  if (error)
    return (
      <div className="boot">
        <Logo />
        <p>{error}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          重新加载
        </button>
      </div>
    );
  if (!atlas)
    return (
      <div className="boot" aria-busy="true">
        <Logo />
        <span className="spinner" />
      </div>
    );
  return (
    <AtlasContext.Provider value={atlas}>
      <Shell privateAvailable={!!priv} />
    </AtlasContext.Provider>
  );
}

function Shell({ privateAvailable }: { privateAvailable: boolean }) {
  const { route, word } = useLocation();
  const onboarded = useStore((s) => s.settings.onboarded);
  const theme = useStore((s) => s.settings.theme);
  const [palette, setPalette] = useState(false);
  const [splash, setSplash] = useState(shouldShowSplash);
  const focus = route.page === "learn";
  useEffect(() => {
    if (!focus && store.get().progress.session?.readingUnit) store.progress(leaveReading);
  }, [focus]);
  const library = ["atlas","ngsl","personal"].includes(route.page);
  const materials = ["course-preview","ethan-lesson","scenes","reading-preview"].includes(route.page);
  const navPage = library ? "atlas" : materials ? "scenes" : route.page;

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA";
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === "/" && !typing && !focus) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [focus]);

  useEffect(() => {
    if (!word) window.scrollTo({ top: 0 });
  }, [route.page]); // eslint-disable-line react-hooks/exhaustive-deps

  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <div className={`app ${focus ? "is-focus" : ""}`}>
      <AutoProgressSync />
      {!focus && (
        <header className="topbar">
          <a className="topbar-logo" href="#/" aria-label="词光 Word Atlas 首页">
            <Logo />
          </a>
          <nav className="topnav" aria-label="主导航">
            {NAV.map(({ page, label }) => (
              <a key={page} href={page === "today" ? "#/" : page === "scenes" ? "#/course-preview" : `#/${page}`} className={navPage === page ? "is-on" : ""} aria-current={navPage === page ? "page" : undefined}>
                {label}
              </a>
            ))}
          </nav>
          <div className="topbar-tools">
            <button className="search-pill" onClick={() => setPalette(true)} aria-label="搜索单词">
              <Search size={17} />
              <span>搜索单词</span>
              <kbd>{navigator.platform.toLowerCase().includes("mac") ? "⌘K" : "Ctrl K"}</kbd>
            </button>
            <AmbiencePicker />
            <button className="icon-btn" onClick={() => store.settings({ theme: dark ? "light" : "dark" })} aria-label={dark ? "切换到浅色" : "切换到深色"}>
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <a className="icon-btn hide-sm" href="#/about" aria-label="关于与开源" title="关于与开源">
              <Github size={19} />
            </a>
          </div>
        </header>
      )}

      <main className="main" id="main">
        {(library || materials) && <nav className="section-switch" aria-label={library?"词库分类":"材料分类"}>
          {(library ? [["atlas","图鉴"],["ngsl","NGSL 高频词"],["personal","个人词库"]] :
            [["course-preview","预习"],["ethan-lesson","课程"],["scenes","词光场景"],["reading-preview","阅读预习"]]).map(([key,title]) =>
             <a key={key} href={"#/"+key+((key==="course-preview" || key==="ethan-lesson") && (route.page==="course-preview" || route.page==="ethan-lesson") && route.library ? "?library="+encodeURIComponent(route.library) : "")} aria-current={route.page===key?"page":undefined}>{title}</a>)}
        </nav>}
        {route.page==="personal" && <div className="page"><PersonalLibrary /></div>}
        {route.page === "today" && <Today />}
        {route.page === "ngsl" && <NgslPage key="ngsl" />}
        {(route.page === "ethan-lesson" || route.page === "course-preview") && <EthanLesson key={route.page} />}
        {route.page === "scenes" && <NgslPage key="scenes" byScene />}
        {route.page === "atlas" && <AtlasPage route={route} />}
        {route.page === "reading-preview" && <ReadingPreviewPage unit={route.unit} />}
        {route.page === "learn" && <Learn />}
        {route.page === "practice" && <Practice />}
        {route.page === "me" && <Me privateAvailable={privateAvailable} />}
        {route.page === "about" && <About />}
      </main>

      {!focus && (
        <footer className="footer">
          <Logo compact />
          <p>
            一词一画，点亮雅思 · 免费开源 ·{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              本版源码
            </a>{" "}
            · <a href={UPSTREAM_REPO_URL} target="_blank" rel="noreferrer">原项目</a> · <a href="#/about">关于与文档</a>
          </p>
        </footer>
      )}

      {!focus && (
        <nav className="tabbar" style={{ gridTemplateColumns: `repeat(${NAV.length}, minmax(0, 1fr))` }} aria-label="主导航">
          {NAV.map(({ page, label, icon: Icon }) => (
            <a key={page} href={page === "today" ? "#/" : page === "scenes" ? "#/course-preview" : `#/${page}`} className={navPage === page ? "is-on" : ""} aria-current={navPage === page ? "page" : undefined}>
              <Icon size={22} strokeWidth={navPage === page ? 2.1 : 1.7} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      )}

      <WordSheet id={word} />
      <Palette open={palette} onClose={() => setPalette(false)} />
      {!onboarded && route.page !== "about" && !splash && <Onboarding />}
      {splash && <Splash onDone={() => setSplash(false)} />}
      <Toasts />
      <AmbienceController />
    </div>
  );
}

function WordSheet({ id }: { id: string | null }) {
  const { route, wordTrail } = useLocation();
  const page = route.page;
  const fromNgsl = page === "ngsl" || page === "scenes" || page === "ethan-lesson";
  const atlas = useAtlas();
  const opened = id !== null;
  useEffect(() => {
    if (opened && store.get().settings.sfx) void cue("page");
  }, [opened]);
  const { entry, error } = useEntry(id);
  const ref = id ? atlas.byId.get(id) : undefined;

  useEntryAutoplay(id, ".sheet");
  const neighbor = useCallback(
    (d: number) => {
      if (!ref) return;
      const n = atlas.words[ref.order + d];
      if (n) go(currentLocation().route, n.id, true);
    },
    [atlas, ref],
  );
  useEffect(() => {
    if (!id || fromNgsl) return;
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "ArrowLeft") neighbor(-1);
      if (e.key === "ArrowRight") neighbor(1);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [id, neighbor, fromNgsl]);
  return (
    <Sheet open={!!id} onClose={closeWord} label={ref ? `${ref.word} 词条` : "词条"} wide>
      {!!wordTrail?.length && <button type="button" className="btn btn-ghost" onClick={returnToExample}>返回上一张词卡</button>}
      {entry ? (
        <EntryView key={entry.id} entry={entry} onLookupWord={openExampleWord}
          preferredPos={route.page === "ngsl" && !wordTrail?.length ? route.sensePos : undefined} />
      ) : error ? (
        <p className="sheet-error">{error}</p>
      ) : (
        <span className="spinner" />
      )}
      {ref && !fromNgsl && (
        <nav className="sheet-nav" aria-label="切换词条">
          <button className="icon-btn" onClick={() => neighbor(-1)} disabled={ref.order === 0} aria-label="上一个">
            <ChevronLeft size={20} />
          </button>
          <span>
            {(ref.order + 1).toLocaleString()} / {atlas.count.toLocaleString()}
          </span>
          <button className="icon-btn" onClick={() => neighbor(1)} disabled={ref.order >= atlas.count - 1} aria-label="下一个">
            <ChevronRight size={20} />
          </button>
        </nav>
      )}
    </Sheet>
  );
}

export { openWord };
