import { NextRequest, NextResponse } from 'next/server';
import { saveClassEdits, signedIn } from '@/lib/store';

// Save the corrected order of a class list and corrected names. Answers with the new list.
export async function PUT(req: NextRequest, ctx: { params: Promise<{ cls: string }> }) {
  if (!(await signedIn())) return NextResponse.json({ error: 'Нэвтрээгүй байна.' }, { status: 401 });
  let { cls } = await ctx.params;
  try { cls = decodeURIComponent(cls); } catch {}
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Буруу өгөгдөл.' }, { status: 400 });
  try {
    return NextResponse.json({ students: await saveClassEdits(cls, body) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
