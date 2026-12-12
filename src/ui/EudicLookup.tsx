import { useState } from "react";
import { ArrowUpRight } from "lucide-react";

export function EudicLookup({ term }: { term: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const windows = /Windows/i.test(navigator.userAgent + " " + navigator.platform) && !/Mobile|Android|iPad/i.test(navigator.userAgent);
  if (!windows) return null;

  async function lookup() {
    setPending(true);
    setMessage("");
    try {
      const url = import.meta.env.BASE_URL + "local/reading-preview/eudic?" + new URLSearchParams({ term });
      const response = await fetch(url, { method: "POST" });
      if (response.status === 404) setMessage("请先安装欧路词典 Windows 桌面版。");
      else if (response.status === 409) setMessage("欧路已收到查词启动请求，请从任务栏打开。");
      else if (!response.ok) setMessage("无法打开欧路词典，请稍后重试。");
    } catch {
      setMessage("无法连接词光的本地查词服务。");
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" className="scene-word reading-eudic" disabled={pending} title="需要安装欧路词典 Windows 桌面版" onClick={() => void lookup()}>
      在欧路查词 <ArrowUpRight size={14} />
    </button>
    {message && <span className="reading-eudic-status" role="status">{message}</span>}
  </>;
}
