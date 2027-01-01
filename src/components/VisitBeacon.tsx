import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { apiUrl } from "../lib/api";

/**
 * Tells the server which page was opened, so the owner can see how many people
 * visit without signing up.
 *
 * Nothing is sent for a signed-in student: the server checks the session and
 * drops their page views, so their own traffic never reaches the visitor count.
 * No content of the page is sent, only the path, and the request is small
 * enough to be a keepalive one that survives a quick navigation.
 */
export default function VisitBeacon() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/api")) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(apiUrl("/api/visit"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: pathname }),
        signal: controller.signal,
        keepalive: true,
      }).catch(() => {
        // A page view that cannot be recorded is not the student's problem.
      });
    }, 600);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [pathname]);

  return null;
}
