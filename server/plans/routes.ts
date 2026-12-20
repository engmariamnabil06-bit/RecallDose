import { Router, type Request } from "express";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { entitlementsFor, aiUsageFor } from "./entitlements.js";

const router = Router();

function sessionToken(req: Request): string | null {
  const cookie = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.trim().slice("session=".length)); } catch { return null; }
}

function toInstant(value: unknown): Temporal.Instant {
  if (value instanceof Date) {
    return Temporal.Instant.fromEpochMilliseconds(value.getTime());
  }
  return Temporal.Instant.from(String(value));
}

router.get("/me", async (req, res) => {
  const token = sessionToken(req);
  const user = token ? await getSessionUser(token) : null;
  // The plans page is public. A visitor who is not signed in gets the free
  // tier and a quiet invitation instead of a 401 in the browser console.
  if (!user) {
    return res.json({
      plan: "FREE",
      status: "GUEST",
      trialStartedAt: null,
      trialEndsAt: null,
      trialDaysRemaining: 0,
      paymentEnabled: false,
      paymentMethods: ["FAWRY_PLUS", "ORANGE_WALLET"],
      message: "Create a free account to start your 60-day trial.",
      guest: true,
    });
  }

  try {
    let subscription = await db.orm.public.Subscription.where({ userId: user.id }).first();

    // Existing accounts receive their trial when they first enter the membership area.
    if (!subscription) {
      const started = Temporal.Now.instant();
      const ends = started.add({ hours: 60 * 24 });
      subscription = await db.orm.public.Subscription.create({
        userId: user.id,
        plan: "FREE_TRIAL",
        status: "TRIALING",
        trialStartedAt: started,
        trialEndsAt: ends,
      });
    }

    if (!subscription) return res.status(500).json({ message: "Could not initialize your membership." });

    const currentSubscription = subscription;
    const now = Temporal.Now.instant();
    const trialEndsAt = toInstant(currentSubscription.trialEndsAt);
    const trialActive =
      currentSubscription.status === "TRIALING" &&
      trialEndsAt.epochMilliseconds > now.epochMilliseconds;

    let activeSubscription = currentSubscription;

    if (currentSubscription.status === "TRIALING" && !trialActive) {
      const expiredSubscription = await db.orm.public.Subscription.where({ id: currentSubscription.id }).update({
        plan: "FREE",
        status: "EXPIRED",
        updatedAt: now,
      });
      if (expiredSubscription) activeSubscription = expiredSubscription;
    }

    const activeTrialEnd = toInstant(activeSubscription.trialEndsAt);
    const daysRemaining = trialActive
      ? Math.max(0, Math.ceil((activeTrialEnd.epochMilliseconds - now.epochMilliseconds) / 86400000))
      : 0;

    // The same resolution the gates use, so the page and the server agree.
    const entitlements = await entitlementsFor(user.id);

    return res.json({
      plan: entitlements.plan,
      status: trialActive ? "TRIALING" : activeSubscription.status,
      limits: { ai: entitlements.limits.ai, aiPerMonth: entitlements.limits.aiPerMonth, uploadsPerDay: entitlements.limits.uploadsPerDay, maxFileBytes: entitlements.limits.maxFileBytes },
      aiUsage: await aiUsageFor(user.id),
      trialStartedAt: activeSubscription.trialStartedAt,
      trialEndsAt: activeSubscription.trialEndsAt,
      trialDaysRemaining: daysRemaining,
      paymentEnabled: false,
      paymentMethods: ["FAWRY_PLUS", "ORANGE_WALLET"],
      message: trialActive
        ? "Your 60-day all-features trial is active."
        : "Your essential free access remains available. Paid plans are not active yet.",
    });
  } catch (error) {
    console.error("load membership status", error);
    return res.status(500).json({ message: "Could not load your membership status." });
  }
});

export default router;
