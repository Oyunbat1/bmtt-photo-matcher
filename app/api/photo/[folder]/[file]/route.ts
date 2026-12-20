import fs from 'fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { getIndex, originalPath, resolveFolder, signedIn, thumbPath } from '@/lib/store';

// A photo of one student. ?full=1 gives the original file, otherwise a small preview.
export async function GET(req: NextRequest, ctx: { params: Promise<{ folder: string; file: string }> }) {
  if (!(await signedIn())) return NextResponse.json({ error: 'Нэвтрээгүй байна.' }, { status: 401 });
  const p = await ctx.params;
  const folder = await resolveFolder(p.folder);
  const idx = folder ? await getIndex(folder) : null;
  // only names from our own list are served, so "../" cannot reach other files
  let file = p.file;
  try { file = decodeURIComponent(file); } catch {}
  const photo = idx?.photos.find((x) => x.name === file);
  if (!folder || !photo) return NextResponse.json({ error: 'Зураг олдсонгүй.' }, { status: 404 });
  const full = req.nextUrl.searchParams.get('full') === '1';
  try {
    const buf = await fs.readFile(full ? originalPath(folder, photo.name) : thumbPath(folder, photo.name));
    const png = full && /\.png$/i.test(photo.name);
    return new NextResponse(new Uint8Array(buf), {
      headers: { 'content-type': png ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=86400' },
    });
  } catch {
    return NextResponse.json({ error: 'Зураг олдсонгүй.' }, { status: 404 });
  }
}
