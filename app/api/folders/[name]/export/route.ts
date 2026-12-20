import { NextRequest, NextResponse } from 'next/server';
import { exportFolder, resolveFolder, signedIn } from '@/lib/store';

export async function POST(_: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  if (!(await signedIn())) return NextResponse.json({ error: 'Нэвтрээгүй байна.' }, { status: 401 });
  const folder = await resolveFolder((await ctx.params).name);
  if (!folder) return NextResponse.json({ error: 'Хавтас олдсонгүй.' }, { status: 404 });
  try {
    return NextResponse.json(await exportFolder(folder));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
