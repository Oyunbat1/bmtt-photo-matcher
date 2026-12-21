import { NextRequest, NextResponse } from 'next/server';
import { addPhoto, resolveFolder, signedIn } from '@/lib/store';

const MAX = 60 * 1024 * 1024;

// Add one photo to a class folder. This route is outside the proxy (photos are larger than
// the proxy's body limit), so it checks the session and the origin itself.
export async function POST(req: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  if (!(await signedIn())) return NextResponse.json({ error: 'Нэвтрээгүй байна.' }, { status: 401 });
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host'))
    return NextResponse.json({ error: 'Буруу эх сурвалж.' }, { status: 403 });
  const folder = await resolveFolder((await ctx.params).name);
  if (!folder) return NextResponse.json({ error: 'Хавтас олдсонгүй.' }, { status: 404 });
  const file = (await req.formData().catch(() => null))?.get('file');
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: 'Зураг сонгоно уу.' }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: `${file.name}: хэт том файл (60 MB-аас их).` }, { status: 400 });
  try {
    return NextResponse.json(await addPhoto(folder, file.name, Buffer.from(await file.arrayBuffer())));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
