import { NextRequest, NextResponse } from 'next/server';
import { checkLogin, COOKIE, cookieOptions, lockedFor, makeToken, noteLogin } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const wait = lockedFor();
  if (wait) return NextResponse.json({ error: `Олон удаа буруу оруулсан. ${wait} секунд хүлээнэ үү.` }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const ok = checkLogin(String(body.user ?? ''), String(body.password ?? ''));
  noteLogin(ok);
  if (!ok) return NextResponse.json({ error: 'Нэр эсвэл нууц үг буруу байна.' }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, makeToken(), cookieOptions);
  return res;
}
