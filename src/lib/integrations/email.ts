import 'server-only';

/**
 * Outbound email is a documented no-op, exactly as ARCHITECTURE.md states:
 * no feature in the required build depends on a paid third-party API, and
 * nothing here sends real email. "Send" on a quotation/invoice (see
 * fn_send_quotation / fn_issue_invoice) only assigns the document its real
 * number and flips its status — it never calls this.
 *
 * This file exists purely as the extension point: wiring a real provider
 * (Resend, SES, Postmark, etc.) later means implementing sendEmail() below
 * and adding the provider's API key as an env var — no other file in the
 * app needs to change, because every call site would go through this one
 * function.
 *
 * Until that's done, calling this just logs what *would* have been sent,
 * so the rest of the app can call it today without erroring, and nothing
 * about a document's status depends on it succeeding.
 */
export interface EmailPayload {
  to: string;
  subject: string;
  body: string;
  /** e.g. a generated quotation/invoice PDF, base64 or a Buffer */
  attachment?: { filename: string; content: Uint8Array | Buffer };
}

export async function sendEmail(payload: EmailPayload): Promise<{ sent: boolean; reason: string }> {
  console.log(`[email stub] Would send "${payload.subject}" to ${payload.to}${payload.attachment ? ` with attachment ${payload.attachment.filename}` : ''}`);
  return { sent: false, reason: 'No email provider is configured. See src/lib/integrations/email.ts.' };
}
