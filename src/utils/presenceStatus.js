export const PRESENCE_STATUS_META = {
  awake: {
    emoji: '😎',
    label: 'Awake',
    arabicLabel: 'صاحي',
  },
  sleeping: {
    emoji: '💤',
    label: 'Sleeping',
    arabicLabel: 'نايم',
  },
  busy: {
    emoji: '🎯',
    label: 'Busy',
    arabicLabel: 'مشغول',
  },
};

export const PRESENCE_EMOJI_OPTIONS = [
  { value: '😎', label: 'Cool' },
  { value: '🔥', label: 'On Fire' },
  { value: '⚡', label: 'Fast' },
  { value: '🚀', label: 'Launch Mode' },
  { value: '✅', label: 'Done' },
  { value: '🧠', label: 'Focus' },
  { value: '💻', label: 'Coding' },
  { value: '📞', label: 'Call' },
  { value: '🤝', label: 'Meeting' },
  { value: '🎯', label: 'Busy' },
  { value: '⏳', label: 'Wait' },
  { value: '☕', label: 'Coffee' },
  { value: '🍽️', label: 'Lunch' },
  { value: '🏃', label: 'Away' },
  { value: '✈️', label: 'Travel' },
  { value: '🏠', label: 'Home' },
  { value: '🌙', label: 'Night' },
  { value: '💤', label: 'Sleeping' },
  { value: '🎮', label: 'Gaming' },
  { value: '📚', label: 'Learning' },
  { value: '🎧', label: 'Deep Work' },
  { value: '🤒', label: 'Sick' },
  { value: '🙌', label: 'Free' },
  { value: '🙂', label: 'Available' },
];

export const normalizePresenceStatus = (value) => {
  const normalized = String(value || '').toLowerCase();
  if (normalized in PRESENCE_STATUS_META) {
    return normalized;
  }
  return '';
};

export const normalizePresenceEmoji = (value) => {
  const normalized = String(value || '').trim();
  if (!normalized) return '';
  return PRESENCE_EMOJI_OPTIONS.some((option) => option.value === normalized)
    ? normalized
    : '';
};

export const resolvePresenceStatus = ({
  presenceStatus,
  isOnline,
  status,
  verificationPending,
} = {}) => {
  const explicit = normalizePresenceStatus(presenceStatus);
  if (explicit) {
    return explicit;
  }

  if (Boolean(verificationPending) || String(status || '').toLowerCase() === 'disabled') {
    return 'busy';
  }

  if (isOnline) {
    return 'awake';
  }

  return 'sleeping';
};

export const getPresenceStatusMeta = (presenceStatus) => {
  const key = normalizePresenceStatus(presenceStatus) || 'sleeping';
  return PRESENCE_STATUS_META[key] || PRESENCE_STATUS_META.sleeping;
};

export const getPresenceEmojiMeta = (emoji) => {
  const normalized = normalizePresenceEmoji(emoji);
  const found = PRESENCE_EMOJI_OPTIONS.find((option) => option.value === normalized);
  return found || null;
};

export const resolvePresenceEmoji = ({
  presenceEmoji,
  presenceStatus,
  isOnline,
  status,
  verificationPending,
} = {}) => {
  const explicitEmoji = normalizePresenceEmoji(presenceEmoji);
  if (explicitEmoji) {
    return explicitEmoji;
  }

  const fallbackStatus = resolvePresenceStatus({
    presenceStatus,
    isOnline,
    status,
    verificationPending,
  });

  return getPresenceStatusMeta(fallbackStatus).emoji;
};
