import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import "./install-app.css";

type InstallPrompt = Event & { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: InstallPrompt | undefined;

window.addEventListener("beforeinstallprompt", event => {
  // Keep browser-supplied install UI available too.
  deferred = event as InstallPrompt;
});
window.addEventListener("appinstalled", () => {
  deferred = undefined;
});

function isStandalone() {
  return matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export default function InstallApp() {
  const [installed, setInstalled] = useState(isStandalone);
  const [showHelp, setShowHelp] = useState(false);
  useEffect(() => {
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  async function install() {
    const prompt = deferred;
    if (!prompt) { setShowHelp(value => !value); return; }
    deferred = undefined;
    try {
      const result = await prompt.prompt();
      if (result.outcome === "accepted") setInstalled(true);
    } catch {
      setShowHelp(true);
    }
  }

  return installed ? null : (
    <div className="rd-install">
      <button type="button" className="rd-install-button" aria-expanded={showHelp} aria-controls="rd-install-help" onClick={() => void install()}>
        <Download size={17} aria-hidden="true" /> Install RecallDose
      </button>
      <div id="rd-install-help" className="rd-install-help" hidden={!showHelp}>
        <p><strong>Android:</strong> In Chrome, tap ⋮, then Add to Home screen → Install.</p>
        <p><strong>iPhone:</strong> In Safari, tap Share, then Add to Home Screen.</p>
        <p>If you opened the site inside another app, open it in Chrome or Safari first.</p>
      </div>
    </div>
  );
}
