import { createHmac, timingSafeEqual } from 'node:crypto';

export function telegramVerifier(token, required) {
  if (required && !token) throw new Error('Для REQUIRE_TELEGRAM=1 требуется BOT_TOKEN.');
  const secret = token && createHmac('sha256', 'WebAppData').update(token).digest();

  return function verify(raw = '') {
    if (typeof raw !== 'string' || raw.length > 8192) return false;
    if (!raw || !secret) return !required;
    const params = new URLSearchParams(raw);
    if (new Set(params.keys()).size !== params.size) return false;
    const hash = params.get('hash');
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return false;
    params.delete('hash');
    params.sort();
    const data = Array.from(params, ([key, value]) => key + '=' + value).join('\n');
    const expected = createHmac('sha256', secret).update(data).digest();
    if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return false;

    const issued = Number(params.get('auth_date'));
    const age = Math.floor(Date.now() / 1000) - issued;
    if (!Number.isSafeInteger(issued) || age < -60 || age > 86400) return false;
    try {
      const id = JSON.parse(params.get('user'))?.id;
      return Number.isSafeInteger(id) && id > 0;
    } catch { return false; }
  };
}
