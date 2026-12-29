export interface EmailJsConfig {
  serviceId: string;
  receivedTemplateId: string;
  resolvedTemplateId: string;
  publicKey: string;
}

export function getEmailJsConfig(): EmailJsConfig {
  const env = import.meta.env ?? {};
  return {
    serviceId: String(env.VITE_EMAILJS_SERVICE_ID ?? '').trim(),
    receivedTemplateId: String(env.VITE_EMAILJS_TEMPLATE_RECEIVED ?? '').trim(),
    resolvedTemplateId: String(env.VITE_EMAILJS_TEMPLATE_RESOLVED ?? '').trim(),
    publicKey: String(env.VITE_EMAILJS_PUBLIC_KEY ?? '').trim(),
  };
}
