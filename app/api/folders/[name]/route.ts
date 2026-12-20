import { NextRequest, NextResponse } from 'next/server';
import { classStudents, getClasses, freshIndex, getState, resolveFolder, saveState, signedIn } from '@/lib/store';

type Ctx = { params: Promise<{ name: string }> };
const err = (error: string, status: number) => NextResponse.json({ error }, { status });

async function payload(folder: string) {
  const [idx, state, classes] = [await freshIndex(folder), await getState(folder), await getClasses()];
  return {
    folder, indexed: !!idx, photos: idx?.photos ?? [], state, classes,
    students: state.classId ? await classStudents(state.classId) : [],
  };
}

export async function GET(_: NextRequest, ctx: Ctx) {
  if (!(await signedIn())) return err('Нэвтрээгүй байна.', 401);
  const folder = await resolveFolder((await ctx.params).name);
  if (!folder) return err('Хавтас олдсонгүй.', 404);
  return NextResponse.json(await payload(folder));
}

// Save the progress of one folder. Answers with the student list of the chosen class.
export async function PUT(req: NextRequest, ctx: Ctx) {
  if (!(await signedIn())) return err('Нэвтрээгүй байна.', 401);
  const folder = await resolveFolder((await ctx.params).name);
  if (!folder) return err('Хавтас олдсонгүй.', 404);
  const body = await req.json().catch(() => null);
  if (!body) return err('Буруу өгөгдөл.', 400);
  await saveState(folder, body);
  return NextResponse.json(await payload(folder));
}
