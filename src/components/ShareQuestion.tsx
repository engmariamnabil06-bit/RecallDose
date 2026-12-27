import { useState } from "react";
import { Link2, Share2 } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import "../styles/share-question.css";
import { apiMessage } from "../lib/apiMessage";

/**
 * The share row under a question.
 *
 * It sits here because the moment a student wants to send a question to a
 * friend is the moment she has just got it wrong, not the moment she opens a
 * menu. The link opens that one question for someone with no account; it never
 * carries her name, her lectures or her answers.
 */
export default function ShareQuestion({ questionId }: { questionId: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");

  async function prepare() {
    if (url) return url;
    const response = await fetch(apiUrl(`/api/share/questions/${encodeURIComponent(questionId)}`), {
      method: "POST", credentials: "include",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(apiMessage(payload, t, "Could not create the link. Try again."));
    const link = `${window.location.origin}${payload.path}`;
    setUrl(link);
    return link;
  }

  async function toggle() {
    setError("");
    if (open) { setOpen(false); return; }
    setBusy(true);
    try {
      await prepare();
      setOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not create the link. Try again."));
    } finally { setBusy(false); }
  }

  async function sendTo(target: "whatsapp" | "telegram") {
    setError("");
    try {
      const link = await prepare();
      const text = `${t("Try this question")} · RecallDose`;
      const share = target === "whatsapp"
        ? `https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`
        : `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
      window.open(share, "_blank", "noopener,noreferrer");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not create the link. Try again."));
    }
  }

  async function copy() {
    setError("");
    try {
      const link = await prepare();
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not create the link. Try again."));
    }
  }

  return <div className="sq-wrap">
    <button type="button" className="sq-toggle" onClick={() => void toggle()} disabled={busy} aria-expanded={open}>
      <Share2 size={14} aria-hidden="true" /> {t("Share")}
    </button>
    {open && <div className="sq-row">
      <button type="button" onClick={() => void sendTo("whatsapp")}>{t("WhatsApp")}</button>
      <button type="button" onClick={() => void sendTo("telegram")}>{t("Telegram")}</button>
      <button type="button" onClick={() => void copy()}>{copied ? t("Link copied") : t("Copy link")}</button>
    </div>}
    {open && <p className="sq-note"><Link2 size={12} aria-hidden="true" /> {t("Anyone with the link can answer this question without an account. Your name and your lectures do not appear.")}</p>}
    {error && <p className="sq-error" role="alert">{error}</p>}
  </div>;
}
