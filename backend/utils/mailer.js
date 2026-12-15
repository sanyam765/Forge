const nodemailer = require("nodemailer");

const outbox = [];
const MAX_OUTBOX = 200;

let cachedTransporter = null;
let cachedMode = null;

function buildActionUrl(kind, token) {
  const clientBase = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
  if (kind === "verify-email") {
    return `${clientBase}/login?mode=verify&token=${encodeURIComponent(token)}`;
  }
  if (kind === "password-reset") {
    return `${clientBase}/login?mode=reset&token=${encodeURIComponent(token)}`;
  }
  return "";
}

async function getTransporter() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    if (cachedTransporter && cachedMode === "smtp") return cachedTransporter;
    const port = Number(process.env.SMTP_PORT) || 587;
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE === "true" || port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    cachedMode = "smtp";
    return cachedTransporter;
  }

  // Never perform external Ethereal calls inside automated test runs
  if (process.env.NODE_ENV === "test" || process.env.NODE_ENV === "production") {
    return null;
  }

  if (cachedTransporter && cachedMode === "ethereal") return cachedTransporter;
  try {
    const testAccount = await nodemailer.createTestAccount();
    cachedTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    cachedMode = "ethereal";
    return cachedTransporter;
  } catch {
    return null;
  }
}

async function dispatchEmail({ to, kind, subject, token, text }) {
  const actionUrl = buildActionUrl(kind, token);
  const from = process.env.SMTP_FROM || "Forge <no-reply@forge.local>";
  const fullText = actionUrl ? `${text}\n\nDirect link: ${actionUrl}` : text;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.5; color: #18181b;">
      <h2 style="margin-bottom: 8px;">${subject}</h2>
      <p>${text}</p>
      ${
        actionUrl
          ? `<p style="margin: 16px 0;"><a href="${actionUrl}" style="display:inline-block;padding:10px 16px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">Continue in Forge</a></p>`
          : ""
      }
      <p style="font-size:12px;color:#52525b;">Token: <code>${token}</code></p>
    </div>
  `.trim();

  let previewUrl = null;
  let transportMode = "memory";

  const transporter = await getTransporter();
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from,
        to,
        subject,
        text: fullText,
        html,
      });
      transportMode = cachedMode || "smtp";
      previewUrl = nodemailer.getTestMessageUrl(info) || null;
    } catch (err) {
      console.error("[MAILER] SMTP send error:", err.message);
    }
  }

  const record = {
    to,
    kind,
    subject,
    token,
    actionUrl,
    previewUrl,
    transportMode,
    text: fullText,
    sentAt: new Date().toISOString(),
  };

  if (process.env.NODE_ENV !== "production") {
    outbox.unshift(record);
    if (outbox.length > MAX_OUTBOX) outbox.length = MAX_OUTBOX;
    if (process.env.NODE_ENV !== "test") {
      console.log(
        `[MAIL:${kind}] to=${to} mode=${transportMode} token=${token}${
          previewUrl ? ` preview=${previewUrl}` : ""
        }`
      );
    }
  }

  if (process.env.MAILER_WEBHOOK_URL) {
    try {
      await fetch(process.env.MAILER_WEBHOOK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.MAILER_WEBHOOK_TOKEN
            ? { Authorization: `Bearer ${process.env.MAILER_WEBHOOK_TOKEN}` }
            : {}),
        },
        body: JSON.stringify(record),
      });
    } catch (err) {
      console.error("[MAILER] Webhook dispatch error:", err.message);
    }
  }

  return record;
}

function getOutbox(emailFilter = null) {
  if (!emailFilter) return [...outbox];
  const clean = String(emailFilter).trim().toLowerCase();
  return outbox.filter((m) => m.to === clean);
}

function clearOutbox() {
  outbox.length = 0;
}

module.exports = {
  dispatchEmail,
  getOutbox,
  clearOutbox,
};
