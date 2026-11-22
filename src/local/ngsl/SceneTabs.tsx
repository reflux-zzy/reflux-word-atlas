import { useLocation } from "../../lib/router";
import { useAudioCollections } from "../useAudioCollections";
import { ImportAudio } from "../../ui/ImportAudio";
export function SceneTabs({ ethan = false }: { ethan?: boolean }) {
  const { route } = useLocation();
  const library = route.page === "ethan-lesson" ? route.library : undefined;
  const collections = useAudioCollections();
  return (
    <nav className="chips scene-tabs" aria-label="场景系列">
      {collections.some((item) => item.id === "ethan") && <a className={`chip-btn ${ethan && !library ? "is-on" : ""}`} href="#/ethan-lesson"
        aria-current={ethan && !library ? "page" : undefined}>{collections.find((item) => item.id === "ethan")?.title ?? "导入课程"}</a>}
      {collections.filter((item) => item.id !== "ethan").map((item) => <a key={item.id}
        className={`chip-btn ${library === item.id ? "is-on" : ""}`}
        href={"#/ethan-lesson?library=" + encodeURIComponent(item.id)} aria-current={library === item.id ? "page" : undefined}>{item.title}</a>)}
      <a className={`chip-btn ${ethan ? "" : "is-on"}`} href="#/scenes"
        aria-current={ethan ? undefined : "page"}>词光场景</a>
      <ImportAudio />
    </nav>
  );
}
