import fs from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { excelDir, getClasses, safe, signedIn } from '@/lib/store';

// Download one class list as Excel.
export async function GET(_: NextRequest, ctx: { params: Promise<{ cls: string }> }) {
  if (!(await signedIn())) return NextResponse.json({ error: 'Нэвтрээгүй байна.' }, { status: 401 });
  let { cls } = await ctx.params;
  try { cls = decodeURIComponent(cls); } catch {}
  const hit = (await getClasses()).find((c) => c.cls === cls);
  if (!hit) return NextResponse.json({ error: 'Анги олдсонгүй.' }, { status: 404 });
  const buf = await fs.readFile(path.join(excelDir, `${safe(hit.cls)}.xlsx`));
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safe(hit.cls))}.xlsx`,
      'cache-control': 'no-store',
    },
  });
}
