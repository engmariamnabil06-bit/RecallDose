/**
 * A crash inside a page must not be a black screen.
 *
 * The failure this exists for: two signed-in pages rendered nothing at all when
 * their data came back unexpected - zero characters, not even the page shell.
 * A student cannot tell whether the site broke or they did, and there is nothing
 * on screen to report. This boundary keeps the shell, says one plain sentence,
 * and offers the only useful action, a reload. The error is logged so the cause
 * can be fixed rather than hidden.
 */
import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept in the console on purpose: this is how the cause gets found.
    console.error("Page crashed", error?.message, info?.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const arabic = typeof document !== "undefined" && document.documentElement.lang === "ar";
    return (
      <div className="rd-loading" role="alert">
        <h2>{arabic ? "الصفحة دي مش راضية تفتح" : "This page did not open"}</h2>
        <p>
          {arabic
            ? "حصلت مشكلة واحنا بنجهز الصفحة. باقي الموقع شغال، وبياناتك محفوظة."
            : "Something went wrong while this page was loading. The rest of the site works and your data is safe."}
        </p>
        <button type="button" className="rd-primary-btn" onClick={() => window.location.reload()}>
          {arabic ? "حدّث الصفحة" : "Reload the page"}
        </button>
      </div>
    );
  }
}
