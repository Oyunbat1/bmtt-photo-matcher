import { NextRequest, NextResponse } from 'next/server';
import { importStudents, signedIn } from '@/lib/store';

const deny = () => NextResponse.json({ error: 'Нэвтрээгүй байна.' }, { status: 401 });

export async function POST(req: NextRequest) {
  if (!(await signedIn())) return deny();
  const file = (await req.formData().catch(() => null))?.get('file');
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: 'Файл сонгоно уу.' }, { status: 400 });
  if (file.size > 30 * 1024 * 1024) return NextResponse.json({ error: 'Файл хэт том байна (30 MB-аас их).' }, { status: 400 });
  try {
    return NextResponse.json(await importStudents(Buffer.from(await file.arrayBuffer())));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
