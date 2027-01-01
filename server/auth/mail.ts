/**
 * One place that actually puts a message on the wire.
 *
 * Until now every sender (the confirmation link, the "this address already has
 * an account" notice, the password reset) called Resend directly, so a
 * deployment with no verified domain could do nothing at all: Resend's free
 * tier only delivers to the account owner's own address until a domain is
 * verified there. That is fine for testing and useless for students.
 *
 * This module keeps the same single entry point but lets the deployment carry
 * more than one provider and use whichever it has:
 *
 *   1. Resend  - RESEND_API_KEY + RESEND_FROM_EMAIL. Needs a verified domain in
 *                the Resend account before it can reach anyone but the owner.
 *                Free tier: 3,000 messages a month, 100 a day.
 *   2. Brevo   - BREVO_API_KEY + BREVO_FROM_EMAIL. Free tier: 300 a day, and it
 *                accepts a single verified sender address (a Gmail address
 *                works), so it can reach students with no domain bought.
 *
 * The first provider that accepts the message wins. A provider that answers
 * with an error is logged by status code only - never the recipient, never the
 * message - and the next one is tried, so one exhausted quota does not take
 * password recovery down with it. When nothing is configured the caller is
 * told so plainly instead of being promised an email that will not come.
 */

export type MailProviderId = "resend" | "brevo";

type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

type ProviderConfig = {
  id: MailProviderId;
  apiKey: string;
  from: string;
};

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function readConfig(id: MailProviderId, keyName: string, fromName: string): ProviderConfig | null {
  const apiKey = process.env[keyName]?.trim() || "";
  const from = process.env[fromName]?.trim() || "";
  if (!apiKey || !from) return null;
  // A malformed From is worse than no provider: it fails at the provider with a
  // 4xx that reads like an outage. Treat it as not configured and say so.
  if (!EMAIL_PATTERN.test(from.replace(/^.*</, "").replace(/>$/, ""))) {
    console.warn(`${fromName} is not a usable address, so ${id} is treated as unconfigured`);
    return null;
  }
  return { id, apiKey, from };
}

/** Providers this deployment can send through, in the order they are tried. */
export function configuredProviders(): ProviderConfig[] {
  return [
    readConfig("resend", "RESEND_API_KEY", "RESEND_FROM_EMAIL"),
    readConfig("brevo", "BREVO_API_KEY", "BREVO_FROM_EMAIL"),
  ].filter((provider): provider is ProviderConfig => provider !== null);
}

/** True when at least one provider could send a message right now. */
export function isMailConfigured(): boolean {
  return configuredProviders().length > 0;
}

/** The address students will see, for logs and for the settings screen. */
export function mailFromAddress(): string | null {
  const providers = configuredProviders();
  return providers.length ? providers[0].from : null;
}

async function sendWithResend(config: ProviderConfig, message: MailMessage): Promise<Response> {
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + config.apiKey,
      "Content-Type": "application/json",
      "User-Agent": "RecallDose/1.0",
    },
    body: JSON.stringify({
      from: config.from,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    }),
    signal: AbortSignal.timeout(12_000),
  });
}

async function sendWithBrevo(config: ProviderConfig, message: MailMessage): Promise<Response> {
  return fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": config.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "RecallDose/1.0",
    },
    body: JSON.stringify({
      sender: { email: config.from.replace(/^.*</, "").replace(/>$/, ""), name: config.from.replace(/<.*$/, "").trim() || "RecallDose" },
      to: [{ email: message.to }],
      subject: message.subject,
      htmlContent: message.html,
      textContent: message.text,
    }),
    signal: AbortSignal.timeout(12_000),
  });
}

export type MailResult =
  | { sent: true; provider: MailProviderId }
  | { sent: false; provider: MailProviderId | null; reason: "not_configured" | "refused" | "unreachable" };

/**
 * Sends one message. Never throws: every caller decides what a failure means.
 *
 * The chain is tried in order, so a provider whose quota ran out or whose key
 * was revoked costs one failed request rather than a lost password reset.
 */
export async function sendMail(message: MailMessage): Promise<MailResult> {
  const providers = configuredProviders();
  if (providers.length === 0) {
    console.warn("no mail provider is configured, so no message was sent");
    return { sent: false, provider: null, reason: "not_configured" };
  }

  let lastReason: "refused" | "unreachable" = "refused";
  for (const config of providers) {
    try {
      const response = config.id === "resend"
        ? await sendWithResend(config, message)
        : await sendWithBrevo(config, message);
      if (response.ok) return { sent: true, provider: config.id };
      lastReason = "refused";
      console.error(`mail provider ${config.id} refused the message with status ${response.status}`);
    } catch (error) {
      lastReason = "unreachable";
      console.error(`mail provider ${config.id} could not be reached:`, error instanceof Error ? error.message : "unknown error");
    }
  }

  return { sent: false, provider: providers[providers.length - 1].id, reason: lastReason };
}
