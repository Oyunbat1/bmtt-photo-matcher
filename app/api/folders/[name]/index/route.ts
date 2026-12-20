import { NextRequest, NextResponse } from 'next/server';
import { indexStep, resolveFolder, signedIn } from '@/lib/store';

// Makes the next few thumbnails. The page repeats the call until "indexed" is true.
export async function POST(_: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  if (!(await signedIn())) return NextResponse.json({ error: 'Нэвтрээгүй байна.' }, { status: 401 });
  const folder = await resolveFolder((await ctx.params).name);
  if (!folder) return NextResponse.json({ error: 'Хавтас олдсонгүй.' }, { status: 404 });
  try {
    return NextResponse.json(await indexStep(folder));
  } catch (e) {
    return NextResponse.json({ error: 'Зураг бэлдэхэд алдаа гарлаа: ' + (e as Error).message }, { status: 500 });
  }
}
