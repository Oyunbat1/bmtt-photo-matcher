import Link from 'next/link';
import { redirect } from 'next/navigation';
import { OUTPUT_DIR, PHOTOS_DIR } from '@/lib/config';
import { folderSummary, getClasses, getStudents, listFolders, signedIn } from '@/lib/store';
import { ExcelUpload, Logout } from './ui';

export const dynamic = 'force-dynamic';

export default async function Home() {
  if (!(await signedIn())) redirect('/login');
  const [students, classes, folders] = [await getStudents(), await getClasses(), await listFolders()];
  const rows = await Promise.all(folders.map(folderSummary));

  return (
    <>
      <header className="top">
        <div><p className="eyebrow">БМТТ · 2-р сургууль</p><h1>Зураг тааруулагч</h1></div>
        <Logout />
      </header>
      <main className="wrap">
        <section className="card">
          <h2>1. Сурагчдын жагсаалт</h2>
          {students.length
            ? <p><b>{students.length}</b> сурагч, <b>{classes.length}</b> анги. Анги бүрийн Excel тусдаа хадгалагдсан.</p>
            : <p>Сургуулийн нэг Excel (эсвэл Numbers) файлаа оруулахад анги бүрээр тусад нь хуваана.</p>}
          <ExcelUpload has={students.length > 0} />
          {classes.length > 0 && (
            <details>
              <summary>Ангийн Excel татах ({classes.length})</summary>
              <div className="chips">
                {classes.map((c) => <a key={c.cls} className="chip" href={`/api/excel/${encodeURIComponent(c.cls)}`}>{c.cls} <i>{c.count}</i></a>)}
              </div>
            </details>
          )}
        </section>

        <section className="card">
          <h2>2. Ангийн зургууд</h2>
          <p className="note">Хавтас: <code>{PHOTOS_DIR}</code>. Нэрлэсэн хуулбар: <code>{OUTPUT_DIR}</code>. Эх зураг өөрчлөгдөхгүй.</p>
          {!rows.length && <p className="msg bad">Зургийн хавтас олдсонгүй.</p>}
          <div className="table">
            {rows.map((r) => (
              <Link key={r.folder} href={`/folder/${encodeURIComponent(r.folder)}`} className="row">
                <span className="name">{r.folder}</span>
                <span>{r.total} зураг</span>
                <span>{r.classId ? `Анги: ${r.classId}` : 'Анги сонгоогүй'}</span>
                <span>{r.indexed ? `${r.confirmed} / ${r.groups} баталсан` : 'Эхлээгүй'}</span>
                <span className={r.indexed && r.exported ? 'tag ok' : 'tag'}>{r.indexed && r.exported ? 'Хуулсан' : r.indexed && r.groups === r.confirmed ? 'Хуулахад бэлэн' : '—'}</span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
