export const generateOtpCode = (length = 6) => {
  // SECURITY FIX: crypto.getRandomValues() uses the OS CSPRNG.
  // Math.random() is seeded and predictable — never use it for security codes.
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  // Map each byte to 0-9 using rejection sampling to avoid modulo bias.
  // Values 0-249 map to 0-9 (250 is divisible by 10); values 250-255 are discarded.
  const digits = [];
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] < 250) {
      digits.push(buf[i] % 10);
    } else {
      // Rejected byte — generate a replacement
      const replacement = new Uint8Array(1);
      do { crypto.getRandomValues(replacement); } while (replacement[0] >= 250);
      digits.push(replacement[0] % 10);
    }
  }
  return digits.join('');
};

export const maskEmail = (email = '') => {
  const value = String(email || '').trim();
  if (!value.includes('@')) {
    return value;
  }

  const [localPart, domain] = value.split('@');
  const visibleLocal = localPart.length <= 2 ? localPart : `${localPart.slice(0, 2)}***`;
  return `${visibleLocal}@${domain}`;
};

export const formatOtpCountdown = (expiresAtSeconds) => {
  if (!expiresAtSeconds) {
    return '10 minutes';
  }

  const remainingSeconds = Math.max(0, Number(expiresAtSeconds) - Math.floor(Date.now() / 1000));
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;

  if (minutes <= 0) {
    return `${seconds}s`;
  }

  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
};
