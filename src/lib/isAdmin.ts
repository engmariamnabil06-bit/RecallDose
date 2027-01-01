import { useEffect, useState } from "react";
import { apiUrl } from "./api";

/**
 * Whether the signed-in account is an administrator.
 *
 * Some navigation is only real for an admin: the exam bank's authoring page,
 * for one. The answer is asked for once per page load and shared, so a rail and
 * a mast on the same screen do not each ask the server the same question. It
 * starts as `false`: a student must never see a link flash into the row and
 * then disappear, and an admin sees the row fill in a moment later.
 */
let cached: Promise<boolean> | null = null;

function askOnce(): Promise<boolean> {
  if (!cached) {
    cached = fetch(apiUrl("/api/auth/me"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => data?.user?.role === "ADMIN")
      .catch(() => false);
  }
  return cached;
}

export function useIsAdmin(): boolean {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    void askOnce().then((answer) => { if (active) setIsAdmin(answer); });
    return () => { active = false; };
  }, []);
  return isAdmin;
}

/** A page that changes who may open it can forget the cached answer. */
export function forgetIsAdmin() {
  cached = null;
}
