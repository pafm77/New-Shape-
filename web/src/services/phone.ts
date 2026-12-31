/**
 * Login identifier for a student: the phone in E.164 form. Returns null when the
 * input is not clearly one phone number. Stored contacts are never rewritten.
 */
export function toE164(input: string, defaultCountry = '+351'): string | null {
  const text = String(input ?? '').trim();
  if (!/^(\+|00)?[\d\s().-]+$/.test(text)) return null;
  let digits = text.replace(/\D/g, '');
  let international = text.startsWith('+');
  if (!international && digits.startsWith('00')) {
    digits = digits.slice(2);
    international = true;
  }
  if (!international) {
    const country = defaultCountry.replace(/\D/g, '');
    const alreadyPrefixed = country === '351' && digits.length === 12 && digits.startsWith('351');
    if (!alreadyPrefixed) digits = country + digits;
  }
  if (digits.startsWith('351')) return /^351[29]\d{8}$/.test(digits) ? `+${digits}` : null;
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}
