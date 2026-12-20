import { notFound, redirect } from 'next/navigation';
import { resolveFolder, signedIn } from '@/lib/store';
import Matcher from './Matcher';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ name: string }> }) {
  if (!(await signedIn())) redirect('/login');
  let { name } = await params;
  try { name = decodeURIComponent(name); } catch {}
  const folder = await resolveFolder(name);
  if (!folder) notFound();
  return <Matcher folder={folder} />;
}
