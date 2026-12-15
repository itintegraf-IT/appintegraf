import nodemailer from "nodemailer";
import { withTestMailPolicy } from "@/lib/mail-transport";
import { getEmailSettings, formatSmtpFrom } from "./email-settings";
import { loadSoftproofTemplates } from "@/lib/makety-softproof-templates-db";
import {
  buildSoftproofEmailHtml,
  escapeHtml,
  getSoftproofTemplate,
  type SoftproofTemplate,
} from "@/lib/makety-softproof-templates";

/**
 * Kanonická URL aplikace pro absolutní odkazy v e-mailech.
 * Priorita: AUTH_URL → NEXTAUTH_URL → APP_URL → VERCEL_URL (nasazení na Vercel) → localhost.
 * Pozor: dříve se kvůli vazbě ?? a ?: při nastaveném AUTH_URL používal špatně jen VERCEL_URL → https://undefined.
 */
function getBaseUrl(): string {
  const explicit =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.APP_URL?.trim();

  if (explicit) {
    return explicit.replace(/\/+$/, "");
  }

  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) {
    const withProto =
      vercel.startsWith("http://") || vercel.startsWith("https://")
        ? vercel
        : `https://${vercel}`;
    return withProto.replace(/\/+$/, "");
  }

  return "http://localhost:3000";
}

export type SendCalendarApprovalEmailParams = {
  toEmail: string;
  toName: string;
  subject: string;
  message: string;
  eventTitle: string;
  eventId: number;
};

/**
 * Odešle e-mail schvalovateli události kalendáře.
 * Používá nastavení z system_settings (admin).
 */
export async function sendCalendarApprovalEmail(
  params: SendCalendarApprovalEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) {
    return { success: true }; // E-mail vypnutý – nepovažujeme za chybu
  }

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/calendar/${params.eventId}`;
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${params.toName},</p>
  <p>${params.message}</p>
  <p><strong>Událost:</strong> ${params.eventTitle}</p>
  <p><a href="${link}" style="display: inline-block; padding: 10px 20px; background: #dc2626; color: white; text-decoration: none; border-radius: 6px;">Otevřít událost ke schválení</a></p>
  <p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte odkaz: ${link}</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: {
        user: settings.user,
        pass: settings.password,
      },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject: params.subject,
      text: `${params.message}\n\nUdálost: ${params.eventTitle}\nOdkaz: ${link}`,
      html,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendCalendarApprovalEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendCalendarReminderEmailParams = {
  toEmail: string;
  toName: string;
  eventTitle: string;
  eventId: number;
  startsAt: Date;
};

/**
 * Připomínka blížící se události (kalendář).
 */
export async function sendCalendarReminderEmail(
  params: SendCalendarReminderEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) {
    return { success: true };
  }

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/calendar/${params.eventId}`;
  const when = params.startsAt.toLocaleString("cs-CZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${params.toName},</p>
  <p>Připomínáme blížící se událost v kalendáři: <strong>${params.eventTitle}</strong></p>
  <p><strong>Začátek:</strong> ${when}</p>
  <p><a href="${link}" style="display: inline-block; padding: 10px 20px; background: #dc2626; color: white; text-decoration: none; border-radius: 6px;">Otevřít událost</a></p>
  <p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte odkaz: ${link}</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: { user: settings.user, pass: settings.password },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));
    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject: `Připomínka: ${params.eventTitle} – INTEGRAF`,
      text: `Blížící se událost: ${params.eventTitle} (${when})\n${link}`,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendCalendarReminderEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendCalendarInviteEmailParams = {
  toEmail: string;
  toName: string;
  /** Kdo zve (tvůrce) */
  creatorName: string;
  eventTitle: string;
  eventId: number;
  /** Např. text o opakující se události */
  extraHint?: string;
};

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * E-mail s pozvánkou k události (účastník kalendáře).
 * Používá stejné SMTP nastavení jako ostatní transakční maily.
 */
export async function sendCalendarInviteEmail(
  params: SendCalendarInviteEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) {
    return { success: true };
  }

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/calendar/${params.eventId}`;
  const hintBlock = params.extraHint
    ? `<p style="color: #4b5563; font-size: 14px;">${escHtml(String(params.extraHint))}</p>`
    : "";
  const toNameH = escHtml(params.toName);
  const creatorH = escHtml(params.creatorName);
  const titleH = escHtml(params.eventTitle);

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${toNameH},</p>
  <p><strong>${creatorH}</strong> vás pozval/a k účasti na události v kalendáři.</p>
  <p><strong>Událost:</strong> ${titleH}</p>
  ${hintBlock}
  <p><a href="${link}" style="display: inline-block; padding: 10px 20px; background: #dc2626; color: white; text-decoration: none; border-radius: 6px;">Otevřít událost</a></p>
  <p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte odkaz: ${link}</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  const textHint = params.extraHint ? `\n\n${params.extraHint}` : "";

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: {
        user: settings.user,
        pass: settings.password,
      },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject: `Pozvánka: ${params.eventTitle} – INTEGRAF`,
      text: `Dobrý den, ${params.toName},\n\n${params.creatorName} vás pozval/a k účasti na události: ${params.eventTitle}.${textHint}\n\nOdkaz: ${link}`,
      html,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendCalendarInviteEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendCalendarInviteResponseEmailParams = {
  toEmail: string;
  toName: string;
  responderName: string;
  eventTitle: string;
  eventId: number;
  action: "approve" | "reject";
  reason?: string;
};

/**
 * E-mail pořadateli po reakci účastníka na pozvánku.
 */
export async function sendCalendarInviteResponseEmail(
  params: SendCalendarInviteResponseEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) {
    return { success: true };
  }

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/calendar/${params.eventId}`;
  const toNameH = escHtml(params.toName);
  const responderH = escHtml(params.responderName);
  const titleH = escHtml(params.eventTitle);
  const reasonH = params.reason ? escHtml(params.reason) : "";
  const isApprove = params.action === "approve";
  const subject = `${isApprove ? "Pozvánka přijata" : "Pozvánka odmítnuta"}: ${params.eventTitle} – INTEGRAF`;

  const reasonBlock =
    !isApprove && reasonH
      ? `<p><strong>Důvod odmítnutí:</strong> ${reasonH}</p>`
      : "";

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${toNameH},</p>
  <p><strong>${responderH}</strong> ${isApprove ? "přijal/a" : "odmítl/a"} pozvánku na událost v kalendáři.</p>
  <p><strong>Událost:</strong> ${titleH}</p>
  ${reasonBlock}
  <p><a href="${link}" style="display: inline-block; padding: 10px 20px; background: #dc2626; color: white; text-decoration: none; border-radius: 6px;">Otevřít událost</a></p>
  <p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte odkaz: ${link}</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  const textReason = !isApprove && params.reason ? `\nDůvod odmítnutí: ${params.reason}` : "";

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: {
        user: settings.user,
        pass: settings.password,
      },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject,
      text: `${params.responderName} ${isApprove ? "přijal/a" : "odmítl/a"} pozvánku na událost: ${params.eventTitle}.${textReason}\n\nOdkaz: ${link}`,
      html,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendCalendarInviteResponseEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendEquipmentRequestResultEmailParams = {
  toEmail: string;
  toName: string;
  requestId: number;
  equipmentType: string;
  /** "approved" | "rejected" | "resolved" */
  result: "approved" | "rejected" | "resolved";
  adminResponse?: string | null;
  itResponse?: string | null;
};

/**
 * Odešle e-mail žadateli o výsledku schvalování požadavku na techniku.
 * Žadatel nemusí mít účet – tato cesta je jediná, jak se o výsledku dozví.
 */
export async function sendEquipmentRequestResultEmail(
  params: SendEquipmentRequestResultEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) return { success: true };

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const resultText =
    params.result === "approved"
      ? "schválen"
      : params.result === "rejected"
      ? "zamítnut"
      : "vyřízen";
  const color =
    params.result === "rejected"
      ? "#dc2626"
      : params.result === "resolved"
      ? "#2563eb"
      : "#16a34a";

  const itBlock = params.itResponse
    ? `<p><strong>Stanovisko IT:</strong><br>${escHtml(String(params.itResponse)).replace(/\n/g, "<br>")}</p>`
    : "";
  const adminBlock = params.adminResponse
    ? `<p><strong>Stanovisko vedení:</strong><br>${escHtml(String(params.adminResponse)).replace(/\n/g, "<br>")}</p>`
    : "";

  const subject = `Požadavek na techniku #${params.requestId} – ${resultText}`;
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${escHtml(params.toName)},</p>
  <p>Váš požadavek <strong>#${params.requestId}</strong> na <strong>${escHtml(params.equipmentType)}</strong> byl
    <strong style="color: ${color};">${resultText}</strong>.</p>
  ${itBlock}
  ${adminBlock}
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  const textLines: string[] = [
    `Dobrý den, ${params.toName},`,
    `Váš požadavek #${params.requestId} na ${params.equipmentType} byl ${resultText}.`,
  ];
  if (params.itResponse) textLines.push(`Stanovisko IT: ${params.itResponse}`);
  if (params.adminResponse) textLines.push(`Stanovisko vedení: ${params.adminResponse}`);

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: { user: settings.user, pass: settings.password },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject,
      text: textLines.join("\n\n"),
      html,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendEquipmentRequestResultEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendEquipmentMovementEmailParams = {
  toEmail: string;
  toName: string;
  subject: string;
  intro: string;
  /** Relativní cesta protokolu, např. /equipment/protokol/predani?assignmentId=1 */
  protocolPath: string;
  protocolLabel?: string;
};

/**
 * E-mail o pohybu majetku (přidělení / vrácení / přesun) s odkazem na tiskový protokol.
 */
export async function sendEquipmentMovementEmail(
  params: SendEquipmentMovementEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) return { success: true };

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}${params.protocolPath.startsWith("/") ? "" : "/"}${params.protocolPath}`;
  const label = params.protocolLabel ?? "Otevřít protokol";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${escHtml(params.toName)},</p>
  <p>${escHtml(params.intro)}</p>
  <p><a href="${escHtml(link)}" style="display: inline-block; padding: 10px 20px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px;">${escHtml(label)}</a></p>
  <p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte odkaz: ${escHtml(link)}</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: { user: settings.user, pass: settings.password },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject: params.subject,
      text: `${params.intro}\n\nProtokol: ${link}`,
      html,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendEquipmentMovementEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendUkolEmailParams = {
  toEmail: string;
  toName: string;
  subject: string;
  intro: string;
  bodyPreview: string;
  orderNumber: string | null;
  ukolId: number;
};

/**
 * E-mail o zadání / změně termínu úkolu (modul Úkoly).
 */
export async function sendUkolEmail(
  params: SendUkolEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) {
    return { success: true };
  }

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/ukoly/${params.ukolId}`;
  const zak = params.orderNumber
    ? `<p><strong>Zakázka:</strong> ${params.orderNumber}</p>`
    : "";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${params.toName},</p>
  <p>${params.intro}</p>
  ${zak}
  <p><strong>Úkol:</strong> ${params.bodyPreview.slice(0, 500)}</p>
  <p><a href="${link}" style="display: inline-block; padding: 10px 20px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px;">Otevřít úkol</a></p>
  <p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte odkaz: ${link}</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: {
        user: settings.user,
        pass: settings.password,
      },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject: params.subject,
      text: `${params.intro}\n\n${params.bodyPreview.slice(0, 500)}\n\nOdkaz: ${link}`,
      html,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendUkolEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendMaketaEmailParams = {
  toEmail: string;
  toName: string;
  subject: string;
  intro: string;
  bodyPreview: string;
  orderNumber: string | null;
  maketaId: number;
  workType?: "maketa" | "grafika";
  /** Volitelný blok údajů o produktu (plain text – escapuje se v HTML). */
  productDetails?: {
    labelCode?: string | null;
    productName?: string | null;
    jobNumber?: string | null;
    productId?: number | null;
  };
  /** Přepsání textu CTA tlačítka. */
  ctaLabel?: string;
  /** Pokud false, sekce „Zadání“ se nevykreslí. */
  includeBodyPreview?: boolean;
  /** Volitelná SMTP příloha (např. PDF připomínek při client_rejected). */
  attachment?: { filename: string; content: Buffer; contentType: string };
};

/**
 * E-mail o události v modulu Makety (zadání, komentář, nabídka, …).
 */
export async function sendMaketaEmail(
  params: SendMaketaEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) {
    return { success: true };
  }

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const baseUrl = getBaseUrl();
  const link = `${baseUrl}/makety/${params.maketaId}`;
  const pd = params.productDetails;
  const productId =
    typeof pd?.productId === "number" && pd.productId > 0 ? pd.productId : null;
  const productLink = productId != null ? `${baseUrl}/iml/products/${productId}` : null;
  const openCta =
    params.ctaLabel?.trim() ||
    (params.workType === "grafika" ? "Otevřít grafiku" : "Otevřít maketu");
  const labelCode = pd?.labelCode?.trim() || "";
  const productName = pd?.productName?.trim() || "";
  const jobNumber = pd?.jobNumber?.trim() || "";
  const orderNumber = params.orderNumber?.trim() || "";
  const zak = orderNumber
    ? `<p><strong>Zakázka:</strong> ${escapeHtml(orderNumber)}</p>`
    : "";
  const productBlock = [
    labelCode
      ? `<p><strong>Kód etikety:</strong> ${escapeHtml(labelCode)}</p>`
      : "",
    productName
      ? `<p><strong>Produkt:</strong> ${escapeHtml(productName)}</p>`
      : "",
    jobNumber ? `<p><strong>Job:</strong> ${escapeHtml(jobNumber)}</p>` : "",
  ]
    .filter(Boolean)
    .join("\n  ");
  const bodySection =
    params.includeBodyPreview === false
      ? ""
      : `<p><strong>Zadání:</strong> ${escapeHtml(params.bodyPreview.slice(0, 500))}</p>`;
  const ctaBtn =
    'display: inline-block; padding: 10px 20px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px;';
  const ctaSecondaryBtn =
    'display: inline-block; padding: 10px 20px; background: #6d28d9; color: white; text-decoration: none; border-radius: 6px; margin-left: 8px;';
  const productCtaHtml = productLink
    ? `<a href="${productLink}" style="${ctaSecondaryBtn}">Otevřít produkt</a>`
    : "";
  const linkHints = [
    `Pokud tlačítko nefunguje, zkopírujte odkaz: ${link}`,
    productLink ? `Produkt: ${productLink}` : "",
  ]
    .filter(Boolean)
    .join("<br>");
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${escapeHtml(params.toName)},</p>
  <p>${params.intro}</p>
  ${zak}
  ${productBlock}
  ${bodySection}
  <p><a href="${link}" style="${ctaBtn}">${escapeHtml(openCta)}</a>${productCtaHtml}</p>
  <p style="color: #666; font-size: 12px;">${linkHints}</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  const textParts = [
    params.intro,
    orderNumber ? `Zakázka: ${orderNumber}` : "",
    labelCode ? `Kód etikety: ${labelCode}` : "",
    productName ? `Produkt: ${productName}` : "",
    jobNumber ? `Job: ${jobNumber}` : "",
    params.includeBodyPreview === false ? "" : params.bodyPreview.slice(0, 500),
    `Odkaz: ${link}`,
    productLink ? `Produkt: ${productLink}` : "",
  ].filter(Boolean);

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: {
        user: settings.user,
        pass: settings.password,
      },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject: params.subject,
      text: textParts.join("\n\n"),
      html,
      attachments: params.attachment
        ? [
            {
              filename: params.attachment.filename,
              content: params.attachment.content,
              contentType: params.attachment.contentType,
            },
          ]
        : undefined,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendMaketaEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendMaketySoftproofEmailParams = {
  toEmail: string;
  toName: string;
  maketaId: number;
  orderNumber: string | null;
  labelCode: string | null;
  pageUrl: string;
  fileName: string;
  locale?: string;
  /** Volitelný doprovodný text od odesílatele. */
  message?: string;
  /** Pokud je zadáno, nebere se šablona z DB (test z formuláře). */
  templateOverride?: SoftproofTemplate;
  /** Volitelná příloha (malé soubory); jinak stačí odkaz. */
  attachment?: { filename: string; content: Buffer; contentType: string };
  /** Použít šablonu připomínky (jiný předmět + úvod). */
  asReminder?: boolean;
};

/**
 * Softproof klientovi – odkaz na veřejný náhled (šablona dle jazyka) a volitelně příloha.
 */
export async function sendMaketySoftproofEmail(
  params: SendMaketySoftproofEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) {
    return { success: true };
  }

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const templates = params.templateOverride
    ? [params.templateOverride]
    : await loadSoftproofTemplates();
  const template = getSoftproofTemplate(templates, params.locale);
  const vars = {
    toName: params.toName,
    maketaId: params.maketaId,
    orderNumber: params.orderNumber,
    labelCode: params.labelCode,
    fileName: params.fileName,
    pageUrl: params.pageUrl,
  };
  const built = buildSoftproofEmailHtml({
    template,
    vars,
    extraMessage: params.message,
    variant: params.asReminder ? "reminder" : "initial",
    previewImageCid:
      params.attachment?.contentType.startsWith("image/") ? "softproof-preview" : undefined,
    previewPdfNote:
      params.attachment?.contentType === "application/pdf" ||
      params.fileName.toLowerCase().endsWith(".pdf"),
  });

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: {
        user: settings.user,
        pass: settings.password,
      },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: formatSmtpFrom(settings, "makety"),
      to: params.toEmail,
      subject: built.subject,
      text: built.text,
      html: built.html,
      attachments: params.attachment
        ? [
            {
              filename: params.attachment.filename,
              content: params.attachment.content,
              contentType: params.attachment.contentType,
              cid: params.attachment.contentType.startsWith("image/")
                ? "softproof-preview"
                : undefined,
            },
          ]
        : undefined,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendMaketySoftproofEmail error:", msg);
    return { success: false, error: msg };
  }
}

/** Prostý e-mail klientovi z grafiky (např. důvod pozastavení). */
export async function sendMaketyClientPlainEmail(params: {
  toEmail: string;
  subject: string;
  text: string;
}): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) {
    return { success: true };
  }
  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }
  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: {
        user: settings.user,
        pass: settings.password,
      },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));
    const html = `<p style="font-family:Arial,sans-serif;white-space:pre-wrap;">${params.text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br/>")}</p>`;
    await transporter.sendMail({
      from: formatSmtpFrom(settings, "makety"),
      to: params.toEmail,
      subject: params.subject,
      text: params.text,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendMaketyClientPlainEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendTestEmailParams = {
  toEmail: string;
  toName?: string;
  /** Volitelné přepsání nastavení (pro test před uložením) */
  settingsOverride?: {
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    password?: string;
    from?: string;
    fromName?: string;
  };
};

/**
 * Odešle testovací e-mail. Používá uložená nastavení nebo override z parametrů.
 */
export async function sendTestEmail(
  params: SendTestEmailParams
): Promise<{ success: boolean; error?: string }> {
  const saved = await getEmailSettings();
  const override = params.settingsOverride ?? {};
  const settings = {
    host: override.host ?? saved.host,
    port: override.port ?? saved.port,
    secure: override.secure ?? saved.secure,
    user: override.user ?? saved.user,
    password: override.password ?? saved.password,
    from: override.from ?? saved.from,
    fromName: override.fromName ?? saved.fromName,
  };

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "Pro odeslání testu vyplňte SMTP uživatele, heslo a odesílatele.",
    };
  }

  const toName = params.toName ?? "Uživateli";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${toName},</p>
  <p>Toto je <strong>testovací e-mail</strong> z aplikace INTEGRAF.</p>
  <p>Pokud jste ho obdrželi, konfigurace SMTP funguje správně.</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Odesláno ${new Date().toLocaleString("cs-CZ")}</p>
</body>
</html>
  `.trim();

  try {
    const transporter = withTestMailPolicy(nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: {
        user: settings.user,
        pass: settings.password,
      },
      tls:
        settings.host.includes("office365") || settings.host.includes("outlook")
          ? { ciphers: "SSLv3", rejectUnauthorized: false }
          : undefined,
    }));

    await transporter.sendMail({
      from: settings.fromName
        ? `"${settings.fromName}" <${settings.from}>`
        : settings.from,
      to: params.toEmail,
      subject: "Testovací e-mail – INTEGRAF",
      text: "Toto je testovací e-mail z aplikace INTEGRAF. Konfigurace SMTP funguje správně.",
      html,
    });

    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendTestEmail error:", msg);
    return { success: false, error: msg };
  }
}

/** Zformátuje platnost tokenu pro e-mail. */
function formatExpiry(d: Date): string {
  return new Intl.DateTimeFormat("cs-CZ", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(d);
}

/** Obálka + základ HTML pro transakční e-maily. */
function wrapHtml(bodyInner: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
${bodyInner}
<hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
<p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body></html>`;
}

async function configuredTransporter() {
  const settings = await getEmailSettings();
  if (!settings.enabled) return { settings, transporter: null as null | ReturnType<typeof nodemailer.createTransport> };
  if (!settings.user || !settings.password || !settings.from) {
    return { settings, transporter: null };
  }
  const transporter = withTestMailPolicy(nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    auth: { user: settings.user, pass: settings.password },
    tls:
      settings.host.includes("office365") || settings.host.includes("outlook")
        ? { ciphers: "SSLv3", rejectUnauthorized: false }
        : undefined,
  }));
  return { settings, transporter };
}

export type SendPasswordResetEmailParams = {
  toEmail: string;
  toName: string;
  token: string;
  expiresAt: Date;
};

/** E-mail s odkazem pro obnovu hesla (self-service i admin-send). */
export async function sendPasswordResetEmail(
  params: SendPasswordResetEmailParams
): Promise<{ success: boolean; error?: string }> {
  const { settings, transporter } = await configuredTransporter();
  if (!settings.enabled) return { success: true };
  if (!transporter) {
    return { success: false, error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)" };
  }

  const link = `${getBaseUrl()}/reset-password?token=${encodeURIComponent(params.token)}`;
  const html = wrapHtml(`
<p>Dobrý den, ${params.toName},</p>
<p>obdrželi jsme žádost o obnovu hesla k Vašemu účtu v aplikaci <strong>INTEGRAF</strong>.</p>
<p><a href="${link}" style="display: inline-block; padding: 12px 24px; background: #dc2626; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">Nastavit nové heslo</a></p>
<p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte do prohlížeče: ${link}</p>
<p><strong>Odkaz je platný do ${formatExpiry(params.expiresAt)}.</strong> Po použití ho již nelze otevřít podruhé.</p>
<p style="color: #666;">Pokud jste o obnovu nepožádali, tento e-mail ignorujte. Vaše stávající heslo zůstává v platnosti.</p>`);

  try {
    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject: "Obnova hesla – INTEGRAF",
      text: `Dobrý den, ${params.toName},\n\nPro obnovu hesla klikněte na odkaz:\n${link}\n\nOdkaz je platný do ${formatExpiry(params.expiresAt)}.`,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendPasswordResetEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendAccountActivationEmailParams = {
  toEmail: string;
  toName: string;
  username: string;
  token: string;
  expiresAt: Date;
  invitedBy?: string | null;
};

/** E-mail s odkazem k prvnímu nastavení hesla (nový účet). */
export async function sendAccountActivationEmail(
  params: SendAccountActivationEmailParams
): Promise<{ success: boolean; error?: string }> {
  const { settings, transporter } = await configuredTransporter();
  if (!settings.enabled) return { success: true };
  if (!transporter) {
    return { success: false, error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)" };
  }

  const link = `${getBaseUrl()}/activate?token=${encodeURIComponent(params.token)}`;
  const invitedLine = params.invitedBy
    ? `<p>Účet pro Vás vytvořil: <strong>${params.invitedBy}</strong>.</p>`
    : "";

  const html = wrapHtml(`
<p>Dobrý den, ${params.toName},</p>
<p>v aplikaci <strong>INTEGRAF</strong> byl pro Vás vytvořen účet.</p>
${invitedLine}
<p><strong>Uživatelské jméno:</strong> ${params.username}</p>
<p>Pro aktivaci a nastavení vlastního hesla klikněte na tlačítko:</p>
<p><a href="${link}" style="display: inline-block; padding: 12px 24px; background: #16a34a; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">Aktivovat účet</a></p>
<p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte do prohlížeče: ${link}</p>
<p><strong>Aktivační odkaz je platný do ${formatExpiry(params.expiresAt)}.</strong></p>`);

  try {
    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject: "Aktivace účtu – INTEGRAF",
      text: `Dobrý den, ${params.toName},\n\nPro aktivaci účtu (username: ${params.username}) a nastavení hesla klikněte na odkaz:\n${link}\n\nOdkaz je platný do ${formatExpiry(params.expiresAt)}.`,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendAccountActivationEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendImlEshopOrderNotifyEmailParams = {
  toEmail: string;
  toName: string;
  orderId: number;
  orderNumber: string;
  customerName: string;
  portalUserLabel?: string | null;
  itemsQty: number;
  itemsSummary: string[];
  totalLabel?: string | null;
  shippingLabel?: string | null;
  notes?: string | null;
};

/** Interní upozornění: nová objednávka z IML e-shopu. */
export async function sendImlEshopOrderNotifyEmail(
  params: SendImlEshopOrderNotifyEmailParams
): Promise<{ success: boolean; error?: string }> {
  const { settings, transporter } = await configuredTransporter();
  if (!settings.enabled) return { success: true };
  if (!transporter) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/iml/orders/${params.orderId}`;
  const name = params.toName.trim() || params.toEmail;
  const itemsHtml =
    params.itemsSummary.length > 0
      ? `<ul>${params.itemsSummary
          .map((line) => `<li>${escapeHtml(line)}</li>`)
          .join("")}</ul>`
      : "";
  const itemsText =
    params.itemsSummary.length > 0
      ? `\nPoložky:\n${params.itemsSummary.map((l) => `- ${l}`).join("\n")}\n`
      : "";
  const portalLine = params.portalUserLabel
    ? `<p><strong>Objednal:</strong> ${escapeHtml(params.portalUserLabel)}</p>`
    : "";
  const portalText = params.portalUserLabel
    ? `\nObjednal: ${params.portalUserLabel}`
    : "";
  const shippingLine = params.shippingLabel
    ? `<p><strong>Doručení:</strong> ${escapeHtml(params.shippingLabel)}</p>`
    : "";
  const shippingText = params.shippingLabel
    ? `\nDoručení: ${params.shippingLabel}`
    : "";
  const notesLine = params.notes?.trim()
    ? `<p><strong>Poznámka:</strong> ${escapeHtml(params.notes.trim())}</p>`
    : "";
  const notesText = params.notes?.trim()
    ? `\nPoznámka: ${params.notes.trim()}`
    : "";
  const totalLine = params.totalLabel
    ? `<br/><strong>Celkem:</strong> ${escapeHtml(params.totalLabel)}`
    : "";
  const totalText = params.totalLabel ? `\nCelkem: ${params.totalLabel}` : "";

  const html = wrapHtml(`
<p>Dobrý den, ${escapeHtml(name)},</p>
<p>v IML e-shopu vznikla <strong>nová objednávka</strong>.</p>
<p><strong>Číslo:</strong> ${escapeHtml(params.orderNumber)}<br/>
<strong>Zákazník:</strong> ${escapeHtml(params.customerName)}<br/>
<strong>Celkem ks:</strong> ${params.itemsQty}${totalLine}</p>
${portalLine}
${shippingLine}
${itemsHtml}
${notesLine}
<p><a href="${link}" style="display: inline-block; padding: 12px 24px; background: #E40101; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">Otevřít objednávku</a></p>`);

  try {
    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject: `Nová objednávka z e-shopu ${params.orderNumber} – ${params.customerName}`,
      text: `Dobrý den, ${name},\n\nv IML e-shopu vznikla nová objednávka.\nČíslo: ${params.orderNumber}\nZákazník: ${params.customerName}\nCelkem ks: ${params.itemsQty}${totalText}${portalText}${shippingText}${itemsText}${notesText}\n\nOtevřít: ${link}`,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendImlEshopOrderNotifyEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendImlEshopOrderConfirmationEmailParams = {
  toEmail: string;
  toName: string;
  orderId: number;
  orderNumber: string;
  customerName: string;
  itemsQty: number;
  itemsSummary: string[];
  totalLabel?: string | null;
  shippingLabel?: string | null;
  notes?: string | null;
  pdfAttachment: {
    filename: string;
    content: Buffer;
  };
};

/** Potvrzení objednávky z e-shopu pro objednatele (PDF příloha). */
export async function sendImlEshopOrderConfirmationEmail(
  params: SendImlEshopOrderConfirmationEmailParams
): Promise<{ success: boolean; error?: string }> {
  const { settings, transporter } = await configuredTransporter();
  if (!settings.enabled) return { success: true };
  if (!transporter) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/public/iml-eshop/orders/${params.orderId}`;
  const name = params.toName.trim() || params.toEmail;
  const itemsHtml =
    params.itemsSummary.length > 0
      ? `<ul>${params.itemsSummary
          .map((line) => `<li>${escapeHtml(line)}</li>`)
          .join("")}</ul>`
      : "";
  const itemsText =
    params.itemsSummary.length > 0
      ? `\nPoložky:\n${params.itemsSummary.map((l) => `- ${l}`).join("\n")}\n`
      : "";
  const shippingLine = params.shippingLabel
    ? `<p><strong>Doručení:</strong> ${escapeHtml(params.shippingLabel)}</p>`
    : "";
  const shippingText = params.shippingLabel
    ? `\nDoručení: ${params.shippingLabel}`
    : "";
  const notesLine = params.notes?.trim()
    ? `<p><strong>Poznámka:</strong> ${escapeHtml(params.notes.trim())}</p>`
    : "";
  const notesText = params.notes?.trim()
    ? `\nPoznámka: ${params.notes.trim()}`
    : "";
  const totalLine = params.totalLabel
    ? `<br/><strong>Celkem:</strong> ${escapeHtml(params.totalLabel)}`
    : "";
  const totalText = params.totalLabel ? `\nCelkem: ${params.totalLabel}` : "";

  const html = wrapHtml(`
<p>Dobrý den, ${escapeHtml(name)},</p>
<p>děkujeme, přijali jsme vaši objednávku z <strong>IML e-shopu Integraf</strong>.</p>
<p><strong>Číslo:</strong> ${escapeHtml(params.orderNumber)}<br/>
<strong>Zákazník:</strong> ${escapeHtml(params.customerName)}<br/>
<strong>Celkem ks:</strong> ${params.itemsQty}${totalLine}</p>
${shippingLine}
${itemsHtml}
${notesLine}
<p>Shrnutí objednávky je v příloze PDF.</p>
<p><a href="${link}" style="display: inline-block; padding: 12px 24px; background: #E40101; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">Zobrazit objednávku</a></p>`);

  try {
    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject: `Potvrzení objednávky ${params.orderNumber} – Integraf`,
      text: `Dobrý den, ${name},\n\nděkujeme, přijali jsme vaši objednávku z IML e-shopu Integraf.\nČíslo: ${params.orderNumber}\nZákazník: ${params.customerName}\nCelkem ks: ${params.itemsQty}${totalText}${shippingText}${itemsText}${notesText}\n\nShrnutí je v příloze PDF.\nZobrazit: ${link}`,
      html,
      attachments: [
        {
          filename: params.pdfAttachment.filename,
          content: params.pdfAttachment.content,
          contentType: "application/pdf",
        },
      ],
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendImlEshopOrderConfirmationEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendImlEshopInquiryNotifyEmailParams = {
  toEmail: string;
  toName: string;
  inquiryId: number;
  inquiryNumber: string;
  customerName: string;
  portalUserLabel?: string | null;
  itemsQty: number;
  itemsSummary: string[];
  totalLabel?: string | null;
  shippingLabel?: string | null;
  notes?: string | null;
};

/** Interní upozornění: nová poptávka z IML e-shopu. */
export async function sendImlEshopInquiryNotifyEmail(
  params: SendImlEshopInquiryNotifyEmailParams
): Promise<{ success: boolean; error?: string }> {
  const { settings, transporter } = await configuredTransporter();
  if (!settings.enabled) return { success: true };
  if (!transporter) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/iml/inquiries/${params.inquiryId}`;
  const name = params.toName.trim() || params.toEmail;
  const itemsHtml =
    params.itemsSummary.length > 0
      ? `<ul>${params.itemsSummary
          .map((line) => `<li>${escapeHtml(line)}</li>`)
          .join("")}</ul>`
      : "";
  const itemsText =
    params.itemsSummary.length > 0
      ? `\nPoložky:\n${params.itemsSummary.map((l) => `- ${l}`).join("\n")}\n`
      : "";
  const portalLine = params.portalUserLabel
    ? `<p><strong>Odeslal:</strong> ${escapeHtml(params.portalUserLabel)}</p>`
    : "";
  const portalText = params.portalUserLabel
    ? `\nOdeslal: ${params.portalUserLabel}`
    : "";
  const shippingLine = params.shippingLabel
    ? `<p><strong>Preferované doručení:</strong> ${escapeHtml(params.shippingLabel)}</p>`
    : "";
  const shippingText = params.shippingLabel
    ? `\nPreferované doručení: ${params.shippingLabel}`
    : "";
  const notesLine = params.notes?.trim()
    ? `<p><strong>Poznámka:</strong> ${escapeHtml(params.notes.trim())}</p>`
    : "";
  const notesText = params.notes?.trim()
    ? `\nPoznámka: ${params.notes.trim()}`
    : "";
  const totalLine = params.totalLabel
    ? `<br/><strong>Orientační celkem:</strong> ${escapeHtml(params.totalLabel)}`
    : "";
  const totalText = params.totalLabel
    ? `\nOrientační celkem: ${params.totalLabel}`
    : "";

  const html = wrapHtml(`
<p>Dobrý den, ${escapeHtml(name)},</p>
<p>v IML e-shopu vznikla <strong>nová poptávka</strong>.</p>
<p><strong>Číslo:</strong> ${escapeHtml(params.inquiryNumber)}<br/>
<strong>Zákazník:</strong> ${escapeHtml(params.customerName)}<br/>
<strong>Celkem ks:</strong> ${params.itemsQty}${totalLine}</p>
${portalLine}
${shippingLine}
${itemsHtml}
${notesLine}
<p><a href="${link}" style="display: inline-block; padding: 12px 24px; background: #E40101; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">Otevřít poptávku</a></p>`);

  try {
    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject: `Nová poptávka z e-shopu ${params.inquiryNumber} – ${params.customerName}`,
      text: `Dobrý den, ${name},\n\nv IML e-shopu vznikla nová poptávka.\nČíslo: ${params.inquiryNumber}\nZákazník: ${params.customerName}\nCelkem ks: ${params.itemsQty}${totalText}${portalText}${shippingText}${itemsText}${notesText}\n\nOtevřít: ${link}`,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendImlEshopInquiryNotifyEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendImlEshopInquiryConfirmationEmailParams = {
  toEmail: string;
  toName: string;
  inquiryId: number;
  inquiryNumber: string;
  customerName: string;
  itemsQty: number;
  itemsSummary: string[];
  totalLabel?: string | null;
  shippingLabel?: string | null;
  notes?: string | null;
};

/** Potvrzení poptávky z e-shopu pro odesílatele (bez PDF). */
export async function sendImlEshopInquiryConfirmationEmail(
  params: SendImlEshopInquiryConfirmationEmailParams
): Promise<{ success: boolean; error?: string }> {
  const { settings, transporter } = await configuredTransporter();
  if (!settings.enabled) return { success: true };
  if (!transporter) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const link = `${getBaseUrl()}/public/iml-eshop/inquiries/${params.inquiryId}`;
  const name = params.toName.trim() || params.toEmail;
  const itemsHtml =
    params.itemsSummary.length > 0
      ? `<ul>${params.itemsSummary
          .map((line) => `<li>${escapeHtml(line)}</li>`)
          .join("")}</ul>`
      : "";
  const itemsText =
    params.itemsSummary.length > 0
      ? `\nPoložky:\n${params.itemsSummary.map((l) => `- ${l}`).join("\n")}\n`
      : "";
  const shippingLine = params.shippingLabel
    ? `<p><strong>Preferované doručení:</strong> ${escapeHtml(params.shippingLabel)}</p>`
    : "";
  const shippingText = params.shippingLabel
    ? `\nPreferované doručení: ${params.shippingLabel}`
    : "";
  const notesLine = params.notes?.trim()
    ? `<p><strong>Poznámka:</strong> ${escapeHtml(params.notes.trim())}</p>`
    : "";
  const notesText = params.notes?.trim()
    ? `\nPoznámka: ${params.notes.trim()}`
    : "";
  const totalLine = params.totalLabel
    ? `<br/><strong>Orientační celkem:</strong> ${escapeHtml(params.totalLabel)}`
    : "";
  const totalText = params.totalLabel
    ? `\nOrientační celkem: ${params.totalLabel}`
    : "";

  const html = wrapHtml(`
<p>Dobrý den, ${escapeHtml(name)},</p>
<p>přijali jsme vaši <strong>poptávku</strong> z IML e-shopu Integraf. Nejde o závaznou objednávku — ozveme se s nabídkou.</p>
<p><strong>Číslo:</strong> ${escapeHtml(params.inquiryNumber)}<br/>
<strong>Zákazník:</strong> ${escapeHtml(params.customerName)}<br/>
<strong>Celkem ks:</strong> ${params.itemsQty}${totalLine}</p>
${shippingLine}
${itemsHtml}
${notesLine}
<p><a href="${link}" style="display: inline-block; padding: 12px 24px; background: #E40101; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">Zobrazit poptávku</a></p>`);

  try {
    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject: `Potvrzení poptávky ${params.inquiryNumber} – Integraf`,
      text: `Dobrý den, ${name},\n\npřijali jsme vaši poptávku z IML e-shopu Integraf. Nejde o závaznou objednávku.\nČíslo: ${params.inquiryNumber}\nZákazník: ${params.customerName}\nCelkem ks: ${params.itemsQty}${totalText}${shippingText}${itemsText}${notesText}\n\nZobrazit: ${link}`,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendImlEshopInquiryConfirmationEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendImlPortalInviteEmailParams = {
  toEmail: string;
  toName: string;
  /** Absolutní URL na /public/iml-eshop/set-password?token=… */
  setPasswordUrl: string;
  expiresAt: Date;
  customerName?: string | null;
};

/** Pozvánka do zákaznického IML e-shopu (nastavení hesla). */
export async function sendImlPortalInviteEmail(
  params: SendImlPortalInviteEmailParams
): Promise<{ success: boolean; error?: string }> {
  const { settings, transporter } = await configuredTransporter();
  if (!settings.enabled) return { success: true };
  if (!transporter) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const name = params.toName.trim() || params.toEmail;
  const customerLine = params.customerName?.trim()
    ? `<p>Účet je vázán na zákazníka: <strong>${params.customerName.trim()}</strong>.</p>`
    : "";
  const customerText = params.customerName?.trim()
    ? `\nÚčet je vázán na zákazníka: ${params.customerName.trim()}.\n`
    : "";
  const link = params.setPasswordUrl;
  const guideUrl = `${getBaseUrl()}/public/iml-eshop/navod`;

  const html = wrapHtml(`
<p>Dobrý den, ${name},</p>
<p>byl pro Vás připraven přístup do <strong>IML zákaznického portálu Integraf</strong> — katalog Vašich produktů a objednávky online.</p>
${customerLine}
<p>Pro nastavení hesla a vstup do portálu klikněte na tlačítko:</p>
<p><a href="${link}" style="display: inline-block; padding: 12px 24px; background: #E40101; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">Nastavit heslo a přihlásit se</a></p>
<p style="color: #666; font-size: 12px;">Pokud tlačítko nefunguje, zkopírujte do prohlížeče:<br/>${link}</p>
<p><strong>Odkaz je platný do ${formatExpiry(params.expiresAt)}.</strong> Po nastavení hesla se přihlásíte e-mailem a heslem na stránce IML objednávek.</p>
<p>Návod pro uživatele portálu: <a href="${guideUrl}">${guideUrl}</a></p>
<p style="color: #666;">Portál je oddělený od firemního intranetu — nemáte přístup do ostatních modulů aplikace.</p>
<p style="color: #666;">Pokud jste o přístup nežádali, tento e-mail ignorujte.</p>`);

  try {
    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject: "Přístup do IML objednávek – Integraf",
      text: `Dobrý den, ${name},\n\nbyl pro Vás připraven přístup do IML zákaznického portálu Integraf (katalog a objednávky).${customerText}\nPro nastavení hesla otevřete odkaz:\n${link}\n\nOdkaz je platný do ${formatExpiry(params.expiresAt)}.\nPo nastavení hesla se přihlásíte e-mailem a heslem. Portál je oddělený od intranetu.\n\nNávod pro uživatele: ${guideUrl}\n\nPokud jste o přístup nežádali, e-mail ignorujte.`,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendImlPortalInviteEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendPasswordChangedEmailParams = {
  toEmail: string;
  toName: string;
  when: Date;
  ip?: string | null;
};

/** Bezpečnostní e-mail po úspěšné změně hesla (info pro majitele účtu). */
export async function sendPasswordChangedEmail(
  params: SendPasswordChangedEmailParams
): Promise<{ success: boolean; error?: string }> {
  const { settings, transporter } = await configuredTransporter();
  if (!settings.enabled) return { success: true };
  if (!transporter) return { success: false, error: "E-mail není nakonfigurován" };

  const ipLine = params.ip ? `<p><strong>IP adresa:</strong> ${params.ip}</p>` : "";
  const html = wrapHtml(`
<p>Dobrý den, ${params.toName},</p>
<p>heslo k Vašemu účtu v aplikaci <strong>INTEGRAF</strong> bylo právě změněno.</p>
<p><strong>Čas změny:</strong> ${formatExpiry(params.when)}</p>
${ipLine}
<p style="color: #b91c1c;">Pokud jste heslo neměnili Vy, <strong>okamžitě kontaktujte správce aplikace</strong> – Váš účet mohl být kompromitován.</p>`);

  try {
    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject: "Heslo bylo změněno – INTEGRAF",
      text: `Heslo k Vašemu účtu INTEGRAF bylo změněno dne ${formatExpiry(params.when)}.${params.ip ? ` IP: ${params.ip}.` : ""}\nPokud jste heslo neměnili, kontaktujte správce aplikace.`,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendPasswordChangedEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendItVendorRequestLinkEmailParams = {
  toEmail: string;
  toName: string;
  requestNumber: string;
  projectName: string | null;
  dueDate: string | null;
  pageUrl: string;
  message?: string | null;
};

/** Odkaz pro externího dodavatele k vyplnění IT síťového formuláře. */
export async function sendItVendorRequestLinkEmail(
  params: SendItVendorRequestLinkEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) return { success: true };

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const projectLine = params.projectName
    ? `<p><strong>Projekt / technologie:</strong> ${escHtml(params.projectName)}</p>`
    : "";
  const dueLine = params.dueDate
    ? `<p><strong>Požadovaný termín:</strong> ${escHtml(params.dueDate)}</p>`
    : "";
  const extra = params.message?.trim()
    ? `<p>${escHtml(params.message.trim()).replace(/\n/g, "<br>")}</p>`
    : "";

  const subject = `INTEGRAF – IT požadavky ${params.requestNumber}`;
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333;">
  <p>Dobrý den, ${escHtml(params.toName || "kolego")},</p>
  <p>společnost INTEGRAF Vás žádá o vyplnění formuláře IT požadavků pro připojení / servis technologie.</p>
  <p><strong>Evidenční číslo:</strong> ${escHtml(params.requestNumber)}</p>
  ${projectLine}
  ${dueLine}
  ${extra}
  <p>Formulář (4 sekce) vyplňte a odešlete prostřednictvím tohoto odkazu (platnost 30 dní). IP adresy a VLAN přidělí IT — uvádějte jen požadavky a porty.</p>
  <p><a href="${escHtml(params.pageUrl)}" style="display:inline-block;background:#dc2626;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;">Otevřít formulář</a></p>
  <p style="font-size:12px;color:#666;">Pokud tlačítko nefunguje, zkopírujte odkaz:<br>${escHtml(params.pageUrl)}</p>
  <p>Odkaz umožňuje pouze vyplnění tohoto formuláře – nemáte přístup do zbytku aplikace.</p>
  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  const text = [
    `Dobrý den, ${params.toName || "kolego"},`,
    `INTEGRAF – formulář IT požadavků ${params.requestNumber}.`,
    params.projectName ? `Projekt: ${params.projectName}` : null,
    params.dueDate ? `Termín: ${params.dueDate}` : null,
    params.message?.trim() || null,
    `Odkaz: ${params.pageUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const transporter = withTestMailPolicy(
      nodemailer.createTransport({
        host: settings.host,
        port: settings.port,
        secure: settings.secure,
        auth: { user: settings.user, pass: settings.password },
        tls:
          settings.host.includes("office365") || settings.host.includes("outlook")
            ? { ciphers: "SSLv3", rejectUnauthorized: false }
            : undefined,
      })
    );

    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject,
      text,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendItVendorRequestLinkEmail error:", msg);
    return { success: false, error: msg };
  }
}

export type SendItVendorReportEmailParams = {
  toEmail: string;
  toName: string;
  requestNumber: string;
  projectName: string | null;
  reportHtml: string;
  approved: boolean;
};

/** HTML report přidělené sítě pro externího dodavatele. */
export async function sendItVendorReportEmail(
  params: SendItVendorReportEmailParams
): Promise<{ success: boolean; error?: string }> {
  const settings = await getEmailSettings();
  if (!settings.enabled) return { success: true };

  if (!settings.user || !settings.password || !settings.from) {
    return {
      success: false,
      error: "E-mail není nakonfigurován (chybí SMTP údaje nebo odesílatel)",
    };
  }

  const previewNote = params.approved
    ? ""
    : `<p style="background:#fffbeb;border:1px solid #fcd34d;padding:10px 12px;border-radius:6px;color:#92400e">Poznámka: požadavek ještě není ve stavu schváleno – zasíláme aktuální náhled.</p>`;

  const subject = `INTEGRAF – IT síťový report ${params.requestNumber}`;
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #333; max-width: 900px; margin: 0 auto; padding: 16px;">
  <p>Dobrý den, ${escHtml(params.toName || "kolego")},</p>
  <p>zasíláme přehled přidělených síťových parametrů k požadavku <strong>${escHtml(params.requestNumber)}</strong>${
    params.projectName ? ` (${escHtml(params.projectName)})` : ""
  }.</p>
  ${previewNote}
  ${params.reportHtml}
  <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
  <p style="color: #999; font-size: 11px;">Tento e-mail byl odeslán automaticky z aplikace INTEGRAF.</p>
</body>
</html>
  `.trim();

  const text = [
    `Dobrý den, ${params.toName || "kolego"},`,
    `INTEGRAF – IT síťový report ${params.requestNumber}.`,
    params.projectName ? `Projekt: ${params.projectName}` : null,
    "Podrobnosti jsou v HTML části e-mailu (tabulky zařízení, IP a firewall).",
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const transporter = withTestMailPolicy(
      nodemailer.createTransport({
        host: settings.host,
        port: settings.port,
        secure: settings.secure,
        auth: { user: settings.user, pass: settings.password },
        tls:
          settings.host.includes("office365") || settings.host.includes("outlook")
            ? { ciphers: "SSLv3", rejectUnauthorized: false }
            : undefined,
      })
    );

    await transporter.sendMail({
      from: settings.fromName ? `"${settings.fromName}" <${settings.from}>` : settings.from,
      to: params.toEmail,
      subject,
      text,
      html,
    });
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("sendItVendorReportEmail error:", msg);
    return { success: false, error: msg };
  }
}


