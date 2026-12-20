import { createHash, createHmac, timingSafeEqual } from 'crypto';

export const COOKIE = 'bmtt_session';
const HOURS = 12;

const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET is missing in .env.local');
  return s;
};
const mac = (v: string) => createHmac('sha256', secret()).update(v).digest('hex');
const same = (a: string, b: string) => {
  const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
};

export function checkLogin(user: string, password: string) {
  const u = process.env.APP_USER, p = process.env.APP_PASSWORD;
  if (!u || !p) return false;
  // evaluate both so timing does not reveal which one was wrong
  const okU = same(user, u), okP = same(password, p);
  return okU && okP;
}

export function makeToken() {
  const exp = String(Date.now() + HOURS * 3600_000);
  return `${exp}.${mac(exp)}`;
}

export function validToken(token: string | undefined) {
  if (!token) return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  return same(sig, mac(exp)) && Number(exp) > Date.now();
}

export const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, path: '/', maxAge: HOURS * 3600 };

// Slow down password guessing: after 5 wrong tries, wait 30 seconds.
let fails = 0, lockedUntil = 0;
export const lockedFor = () => Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
export function noteLogin(ok: boolean) {
  if (ok) { fails = 0; return; }
  if (++fails >= 5) { fails = 0; lockedUntil = Date.now() + 30_000; }
}
