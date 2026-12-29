import { getEmailJsConfig, type EmailJsConfig } from '../config/email';
import { label, URGENCY_NAMES, type GreenFixReport } from './reports';

export interface ReceivedEmailParams {
  to_email: string;
  to_name: string;
  type: string;
  place: string;
  urgency: string;
}

export interface ResolvedEmailParams {
  to_email: string;
  to_name: string;
  type: string;
  place: string;
}

export type EmailSendResult =
  | { ok: true }
  | { ok: false; reason: string };

const EMAILJS_ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';
const SEND_TIMEOUT_MS = 8000;

export function buildReceivedEmailParams(
  report: Pick<GreenFixReport, 'type' | 'custom' | 'place' | 'urgency'>,
  contact: { name: string; email: string },
): ReceivedEmailParams {
  return {
    to_email: contact.email.trim(),
    to_name: contact.name.trim(),
    type: label(report),
    place: report.place.trim(),
    urgency: URGENCY_NAMES[report.urgency] || 'Normal',
  };
}

export function buildResolvedEmailParams(
  report: Pick<GreenFixReport, 'type' | 'custom' | 'place'>,
  contact: { name: string; email: string },
): ResolvedEmailParams {
  return {
    to_email: contact.email.trim(),
    to_name: contact.name.trim(),
    type: label(report),
    place: report.place.trim(),
  };
}

export async function sendEmailJsTemplate(
  templateId: string,
  templateParams: Record<string, string>,
  config: EmailJsConfig = getEmailJsConfig(),
  fetchImpl: typeof fetch = fetch,
): Promise<EmailSendResult> {
  if (!config.serviceId || !config.publicKey || !templateId) {
    return { ok: false, reason: 'Email service is not configured.' };
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);

  try {
    const response = await fetchImpl(EMAILJS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: config.serviceId,
        template_id: templateId,
        user_id: config.publicKey,
        template_params: templateParams,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, reason: `Email request failed (${response.status}).` };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Email service could not be reached.' };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function sendReceivedEmail(
  report: Pick<GreenFixReport, 'type' | 'custom' | 'place' | 'urgency'>,
  contact: { name: string; email: string },
  config: EmailJsConfig = getEmailJsConfig(),
  fetchImpl: typeof fetch = fetch,
): Promise<EmailSendResult> {
  const params = buildReceivedEmailParams(report, contact);
  return sendEmailJsTemplate(
    config.receivedTemplateId,
    { ...params },
    config,
    fetchImpl,
  );
}

export async function sendResolvedEmail(
  report: Pick<GreenFixReport, 'type' | 'custom' | 'place'>,
  contact: { name: string; email: string },
  config: EmailJsConfig = getEmailJsConfig(),
  fetchImpl: typeof fetch = fetch,
): Promise<EmailSendResult> {
  const params = buildResolvedEmailParams(report, contact);
  return sendEmailJsTemplate(
    config.resolvedTemplateId,
    { ...params },
    config,
    fetchImpl,
  );
}
