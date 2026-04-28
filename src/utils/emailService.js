import emailjs from '@emailjs/browser';

const SERVICE_ID = import.meta.env.VITE_EMAILJS_SERVICE_ID || '';
const PUBLIC_KEY = import.meta.env.VITE_EMAILJS_PUBLIC_KEY || '';
const LOGIN_TEMPLATE_ID = import.meta.env.VITE_EMAILJS_LOGIN_TEMPLATE_ID || '';
const ADMIN_TEMPLATE_ID = import.meta.env.VITE_EMAILJS_ADMIN_TEMPLATE_ID || '';
const REPORT_TEMPLATE_ID = import.meta.env.VITE_EMAILJS_REPORT_TEMPLATE_ID || '';

let emailjsInitialized = false;
let lastEmailSendAt = 0;

const EMAILJS_MIN_INTERVAL_MS = 1100;
const EMAILJS_MAX_RETRIES = 2;

const hasConfig = (templateId) => Boolean(SERVICE_ID && PUBLIC_KEY && templateId);

const isReportTemplateReused = () => Boolean(
  REPORT_TEMPLATE_ID
  && (REPORT_TEMPLATE_ID === LOGIN_TEMPLATE_ID || REPORT_TEMPLATE_ID === ADMIN_TEMPLATE_ID),
);

export const getReportEmailConfigIssue = () => {
  if (!SERVICE_ID) {
    return 'EmailJS service is missing. Set VITE_EMAILJS_SERVICE_ID.';
  }

  if (!PUBLIC_KEY) {
    return 'EmailJS public key is missing. Set VITE_EMAILJS_PUBLIC_KEY.';
  }

  if (!REPORT_TEMPLATE_ID) {
    return 'Report template is missing. Set VITE_EMAILJS_REPORT_TEMPLATE_ID.';
  }

  if (isReportTemplateReused()) {
    return 'Report template must be different from OTP/Admin templates. Create a dedicated EmailJS report template and set VITE_EMAILJS_REPORT_TEMPLATE_ID to it.';
  }

  return '';
};

const sleep = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

const ensureEmailJsInitialized = () => {
  if (emailjsInitialized || !PUBLIC_KEY) {
    return;
  }

  emailjs.init(PUBLIC_KEY);
  emailjsInitialized = true;
};

const mapEmailDeliveryError = (error) => {
  const statusCode = Number(error?.status || 0);
  const rawMessage = String(error?.text || error?.message || '').trim();
  const normalized = rawMessage.toLowerCase();
  const currentHost = typeof window !== 'undefined' ? window.location.host : '';

  if (statusCode === 429 || normalized.includes('too many requests')) {
    return 'Email service is temporarily rate-limited. Please retry in a few seconds.';
  }

  if (normalized.includes('origin') && normalized.includes('not allowed')) {
    return `Email sending is blocked for this domain (${currentHost || 'current host'}). Add this domain to EmailJS allowed origins, then retry.`;
  }

  if (normalized.includes('subscription') || normalized.includes('limit') || normalized.includes('quota')) {
    return 'EmailJS usage limit reached for the current plan. Upgrade the plan or wait for quota reset.';
  }

  if (normalized.includes('public key') || normalized.includes('api key') || normalized.includes('invalid key')) {
    return 'EmailJS public key is invalid or missing. Check VITE_EMAILJS_PUBLIC_KEY.';
  }

  if (normalized.includes('service') && normalized.includes('not found')) {
    return 'EmailJS service ID is invalid. Check VITE_EMAILJS_SERVICE_ID.';
  }

  if (normalized.includes('template') && normalized.includes('not found')) {
    return 'EmailJS template ID is invalid. Check VITE_EMAILJS_REPORT_TEMPLATE_ID.';
  }

  if (normalized.includes('network') || normalized.includes('failed to fetch')) {
    return 'Network error while sending email. Check internet connection and retry.';
  }

  return rawMessage || 'Unable to send email right now. Please try again.';
};

const isRetryableEmailError = (error) => {
  const statusCode = Number(error?.status || 0);
  const rawMessage = String(error?.text || error?.message || '').toLowerCase();

  return (
    statusCode === 429
    || statusCode >= 500
    || rawMessage.includes('too many requests')
    || rawMessage.includes('network')
    || rawMessage.includes('failed to fetch')
    || rawMessage.includes('timeout')
  );
};

const applyEmailRateLimitPacing = async () => {
  const now = Date.now();
  const waitMs = Math.max(0, EMAILJS_MIN_INTERVAL_MS - (now - lastEmailSendAt));
  if (waitMs > 0) {
    await sleep(waitMs);
  }
};

const sendTemplateEmail = async ({ templateId, payload }) => {
  if (!hasConfig(templateId)) {
    throw new Error('Email delivery is not configured yet. Set EmailJS environment variables first.');
  }

  ensureEmailJsInitialized();

  let attempt = 0;
  let lastError = null;

  while (attempt <= EMAILJS_MAX_RETRIES) {
    await applyEmailRateLimitPacing();

    try {
      const response = await emailjs.send(SERVICE_ID, templateId, payload);
      lastEmailSendAt = Date.now();
      return response;
    } catch (error) {
      lastEmailSendAt = Date.now();
      lastError = error;

      if (attempt === EMAILJS_MAX_RETRIES || !isRetryableEmailError(error)) {
        break;
      }

      attempt += 1;
      await sleep(900 * attempt);
    }
  }

  throw new Error(mapEmailDeliveryError(lastError));
};

export const hasLoginOtpEmailConfig = () => hasConfig(LOGIN_TEMPLATE_ID);
export const hasAdminInviteEmailConfig = () => hasConfig(ADMIN_TEMPLATE_ID);
export const hasReportEmailConfig = () => !getReportEmailConfigIssue();

export const sendLoginOtpEmail = async (payload) => {
  return sendTemplateEmail({ templateId: LOGIN_TEMPLATE_ID, payload });
};

export const sendAdminInviteEmail = async (payload) => {
  return sendTemplateEmail({ templateId: ADMIN_TEMPLATE_ID, payload });
};

export const sendReportScheduleEmail = async (payload) => {
  const configIssue = getReportEmailConfigIssue();
  if (configIssue) {
    throw new Error(configIssue);
  }

  return sendTemplateEmail({ templateId: REPORT_TEMPLATE_ID, payload });
};
