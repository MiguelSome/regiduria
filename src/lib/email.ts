import "server-only";

type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export type SendEmailResult = {
  ok: boolean;
  /** true cuando no hay proveedor configurado y el correo solo se registra. */
  skipped?: boolean;
  error?: string;
};

/**
 * Envío de correo con Resend. Si no hay `RESEND_API_KEY`, no falla: registra el
 * mensaje en el log para poder desarrollar y probar la invitación sin proveedor.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "Regiduría <no-reply@regiduria.local>";

  if (!apiKey) {
    console.info(`[email] Sin RESEND_API_KEY. Correo para ${input.to}: ${input.subject}\n${input.text}`);
    return { ok: false, skipped: true };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("[email] Resend respondió", response.status, detail);
      return { ok: false, error: `Resend respondió ${response.status}.` };
    }

    return { ok: true };
  } catch (error) {
    console.error("[email] sendEmail", error);
    return { ok: false, error: "No se pudo conectar con el proveedor de correo." };
  }
}
