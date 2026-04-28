const includesAny = (text, keywords) => keywords.some((keyword) => text.includes(keyword));

const sanitizeMessage = (message) => String(message || '').replace(/\s+/g, ' ').trim();

const inferCategory = (normalizedMessage) => {
  if (includesAny(normalizedMessage, ['password', 'reset', 'login', 'otp', 'account', 'signin', 'sign in', 'كلمة', 'مرور', 'دخول', 'حساب'])) {
    return 'Account';
  }

  if (includesAny(normalizedMessage, ['sensor', 'device', 'offline', 'online', 'temperature', 'vibration', 'sound', 'air quality', 'sensor', 'device', 'حرارة', 'اهتزاز', 'جهاز'])) {
    return 'Device';
  }

  if (includesAny(normalizedMessage, ['alert', 'alarm', 'critical', 'warning', 'incident', 'تنبيه', 'تحذير', 'انذار'])) {
    return 'Alert';
  }

  if (includesAny(normalizedMessage, ['report', 'pdf', 'csv', 'email', 'schedule', 'export', 'تقرير', 'ايميل', 'تصدير'])) {
    return 'Analytics';
  }

  return 'General';
};

const inferPriority = (normalizedMessage) => {
  if (includesAny(normalizedMessage, ['urgent', 'critical', 'down', 'stopped', 'asap', 'immediately', 'عاجل', 'فورا', 'متوقف'])) {
    return 'High';
  }

  return 'Medium';
};

const buildGuidance = (category) => {
  if (category === 'Account') {
    return 'Account issue detected. You can open Security page and use reset password or verify 2FA settings while the team reviews your request.';
  }

  if (category === 'Device') {
    return 'Device or sensor issue detected. Please share device ID, last known status, and timestamp for faster diagnosis.';
  }

  if (category === 'Alert') {
    return 'Alert-related issue detected. Please include alert ID, severity, and whether it was acknowledged or resolved.';
  }

  if (category === 'Analytics') {
    return 'Report or analytics issue detected. Please include report type, schedule name, and recipient email if sending failed.';
  }

  return 'Please include exact steps, expected result, and actual result so support can act quickly.';
};

const buildTicketSubject = (message) => {
  const compact = sanitizeMessage(message);
  if (!compact) {
    return 'Live chat follow-up request';
  }

  return `Live chat follow-up: ${compact.slice(0, 64)}${compact.length > 64 ? '...' : ''}`;
};

export const SUPPORT_AGENT_SYSTEM_PROMPT = [
  'You are iPredict Support Assistant.',
  'Always acknowledge user frustration politely and provide one practical next step.',
  'Do not claim a human action happened unless it actually happened in the system.',
  'When no live support agent is online, suggest creating or updating a support ticket.',
  'Keep responses short, actionable, and professional.',
  'Use calm language in English; if the user writes Arabic words, keep the reply simple and clear.',
].join(' ');

const buildEmpathyLine = (normalizedMessage) => {
  if (includesAny(normalizedMessage, ['urgent', 'critical', 'down', 'stopped', 'عاجل', 'فورا', 'متوقف'])) {
    return 'I understand this is urgent and I will keep the next steps focused.';
  }

  if (includesAny(normalizedMessage, ['error', 'failed', 'problem', 'issue', 'مشكلة', 'خطا'])) {
    return 'I understand this issue is blocking your workflow.';
  }

  return 'Thanks for sharing the details.';
};

export const generateSupportAgentReply = ({
  message,
  supportAvailable,
  onlineAgentsCount = 0,
  hasOpenTicket = false,
  requesterIsSupportAgent = false,
}) => {
  const normalizedMessage = sanitizeMessage(message).toLowerCase();
  const category = inferCategory(normalizedMessage);
  const priority = inferPriority(normalizedMessage);
  const guidance = buildGuidance(category);
  const subject = buildTicketSubject(message);
  const empathy = buildEmpathyLine(normalizedMessage);

  const availabilityLine = supportAvailable
    ? `A live support agent is online (${onlineAgentsCount}). Your message has been forwarded.`
    : 'No live support agent is online right now.';

  const ticketLine = requesterIsSupportAgent
    ? 'Assistant note: this message is logged in the support timeline for visibility.'
    : supportAvailable
    ? 'You can continue chatting here for real-time follow-up.'
    : hasOpenTicket
      ? 'You already have an open support ticket, so your new message will be linked to that follow-up.'
      : 'I can create a support ticket from this message so the team can follow up quickly.';

  return {
    text: `${empathy} ${availabilityLine} ${guidance} ${ticketLine}`.trim(),
    autoCreateTicket: !requesterIsSupportAgent && !supportAvailable && !hasOpenTicket,
    ticketSuggestion: {
      subject,
      category,
      priority,
      description: `Auto-triaged by support assistant. Category: ${category}. Priority: ${priority}.`,
    },
  };
};
