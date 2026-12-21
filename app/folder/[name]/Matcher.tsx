'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fullName, plan, type Photo, type Row, type State, type Student } from '@/lib/plan';

type Data = {
  folder: string; indexed: boolean; photos: Photo[]; state: State;
  classes: { cls: string; count: number }[]; students: Student[];
};

const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB');
const pose = (p: Photo) => (p.yaw === undefined ? '' : p.yaw === null ? 'нүүр олдоогүй' : Math.abs(p.yaw) < 0.6 ? 'урдаас' : 'хажуугаас');

export default function Matcher({ folder }: { folder: string }) {
  const api = `/api/folders/${encodeURIComponent(folder)}`;
  const src = (name: string, full = false) => `/api/photo/${encodeURIComponent(folder)}/${encodeURIComponent(name)}${full ? '?full=1' : ''}`;

  const [data, setData] = useState<Data | null>(null);
  const latest = useRef<Data | null>(null);
  const put = useCallback((d: Data) => { latest.current = d; setData(d); }, []);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [cur, setCur] = useState(0);
  const [picking, setPicking] = useState(false);
  const [filter, setFilter] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const [saved, setSaved] = useState<'ok' | 'saving' | 'failed'>('ok');
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState<{ last: string; first: string } | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const [adding, setAdding] = useState<{ text: string; ok: boolean; busy: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const started = useRef(false);

  // Load the folder. The first visit (and any visit after photos were added) also prepares
  // previews, a few photos per request.
  const load = useCallback(async (first: boolean) => {
    try {
      let d: Data = await fetch(api).then((r) => r.json());
      if ((d as { error?: string }).error) throw new Error((d as { error?: string }).error);
      while (!d.indexed) {
        const s = await fetch(`${api}/index`, { method: 'POST' }).then((r) => r.json());
        if (s.error) throw new Error(s.error);
        if (s.wait) await new Promise((r) => setTimeout(r, 1500));
        else setProgress({ done: s.done, total: s.total });
        if (s.indexed) d = await fetch(api).then((r) => r.json());
      }
      put(d);
      setProgress(null);
      if (first) {
        const P = plan(d.photos, d.students, d.state);
        const open = P.rows.findIndex((r) => r.status === 'suggested' || r.status === 'none');
        setCur(open < 0 ? 0 : open);
      }
    } catch (e) {
      setError((e as Error).message || 'Ачаалж чадсангүй.');
    }
  }, [api, put]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    load(true);
  }, [load]);

  const P = useMemo(() => (data ? plan(data.photos, data.students, data.state) : null), [data]);
  const row: Row | undefined = P?.rows[Math.min(cur, (P?.rows.length || 1) - 1)];

  /** Change the progress and save it. Saves run one after another so an older one never wins. */
  const change = useCallback((fn: (s: State) => State) => {
    const d = latest.current;
    if (!d) return;
    const state = fn(structuredClone(d.state));
    const newClass = state.classId !== d.state.classId;
    put({ ...d, state });
    setResult(null);
    setSaved('saving');
    queue.current = queue.current.then(async () => {
      const res = await fetch(api, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(state) }).catch(() => null);
      if (!res?.ok) { setSaved('failed'); return; }
      const j: Data = await res.json();
      setSaved('ok');
      // a new class brings a new student list
      if (newClass && latest.current && j.state.classId === latest.current.state.classId) put({ ...latest.current, students: j.students });
    });
  }, [api, put]);

  const nextOpen = (from: number, rows: Row[]) => {
    const n = rows.length;
    for (let k = 1; k <= n; k++) {
      const r = rows[(from + k) % n];
      if (r.status === 'suggested' || r.status === 'none') return r.index;
    }
    return from;
  };

  const setPick = (r: Row, id: string | null) => {
    change((s) => {
      if (id === null) delete s.picks[r.key]; else s.picks[r.key] = id;
      return s;
    });
    setPicking(false); setFilter('');
    if (id !== null && P) setCur(nextOpen(r.index, P.rows));
  };

  /** Start a new student at this photo, or join it to the previous student. */
  const toggleBreak = (name: string, startsGroup: boolean) => change((s) => {
    s.brk[name] = !startsGroup;
    if (startsGroup) delete s.picks[name]; // the group is gone, so is its answer
    return s;
  });

  const skipPhoto = (r: Row, name: string) => change((s) => {
    s.skip.push(name);
    const i = r.photos.findIndex((p) => p.name === name), next = r.photos[1];
    if (i === 0 && next) {
      s.brk[next.name] = true; // the rest of the group stays a group
      if (r.key in s.picks) { s.picks[next.name] = s.picks[r.key]; }
    }
    delete s.picks[name];
    return s;
  });
  const restorePhoto = (name: string) => change((s) => {
    s.skip = s.skip.filter((n) => n !== name);
    // undo what removing a group's first photo did: the next photo was made the start of the group
    const all = latest.current!.photos, i = all.findIndex((p) => p.name === name);
    const next = all.slice(i + 1).find((p) => !s.skip.includes(p.name));
    if (next && s.brk[next.name] === true) {
      delete s.brk[next.name];
      if (next.name in s.picks) { s.picks[name] = s.picks[next.name]; delete s.picks[next.name]; }
    }
    return s;
  });

  /** Save a corrected order or corrected names of the class list (shared by every folder of this class). */
  const saveClass = (students: Student[], body: { order?: string[]; names?: Record<string, { last: string; first: string }> }) => {
    const d = latest.current;
    if (!d) return;
    const cls = d.state.classId;
    put({ ...d, students });
    setSaved('saving');
    queue.current = queue.current.then(async () => {
      const res = await fetch(`/api/classes/${encodeURIComponent(cls)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
      setSaved(res?.ok ? 'ok' : 'failed');
    });
  };

  /** Two groups trade students: the list order is corrected, and confirmed answers follow. */
  const swapNames = (a: Row, b: Row) => {
    const d = latest.current;
    if (!d || !a.student || !b.student || a.index === b.index) return;
    const A = a.student.id, B = b.student.id;
    const students = d.students.map((s) => (s.id === A ? b.student! : s.id === B ? a.student! : s));
    saveClass(students, { order: students.map((s) => s.id) });
    change((s) => {
      if (a.status === 'confirmed') s.picks[a.key] = B;
      if (b.status === 'confirmed') s.picks[b.key] = A;
      return s;
    });
  };

  const saveName = (st: Student) => {
    const d = latest.current;
    if (!d || !editing) return;
    const tidy = (x: string) => x.replace(/\s+/g, ' ').trim();
    const name = { last: tidy(editing.last), first: tidy(editing.first) };
    if (!name.last && !name.first) return;
    saveClass(d.students.map((s) => (s.id === st.id ? { ...s, ...name } : s)), { names: { [st.id]: name } });
    setEditing(null);
  };

  /** Add photos (a student who came late) to this class folder, then prepare them like the rest. */
  async function addPhotos(files: File[]) {
    if (!files.length) return;
    let added = 0, same = 0;
    for (const [i, f] of files.entries()) {
      setAdding({ text: `Нэмж байна… ${i + 1} / ${files.length}`, ok: true, busy: true });
      const body = new FormData();
      body.set('file', f);
      const res = await fetch(`/api/upload/${encodeURIComponent(folder)}`, { method: 'POST', body }).catch(() => null);
      const j = await res?.json().catch(() => null);
      if (!res?.ok) { setAdding({ text: j?.error || `${f.name}: нэмж чадсангүй.`, ok: false, busy: false }); if (added) await load(false); return; }
      if (j.added) added++; else same++;
    }
    setAdding({ text: 'Зургийг бэлдэж байна…', ok: true, busy: true });
    await queue.current;
    await load(false);
    setAdding({ text: `${added} зураг нэмлээ.` + (same ? ` ${same} зураг аль хэдийн энэ хавтсанд байсан.` : '') + ' Авсан цагаараа бүлэгт орсон; ихэвчлэн жагсаалтын төгсгөлд байна.', ok: true, busy: false });
  }

  // Keyboard: Enter = yes, N = no, arrows = previous / next group
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (zoom) { if (e.key === 'Escape') setZoom(null); return; }
      if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(t.tagName) || !P || !row) return;
      if (e.key === 'ArrowRight') setCur((c) => Math.min(P.rows.length - 1, c + 1));
      else if (e.key === 'ArrowLeft') setCur((c) => Math.max(0, c - 1));
      else if (e.key === 'Enter' && row.status === 'suggested' && !picking) setPick(row, row.student!.id);
      else if (e.key.toLowerCase() === 'n' && data?.state.classId) setPicking(true);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (error) return <main className="wrap"><p className="msg bad" role="alert">{error}</p><Link className="btn" href="/">← Бүх анги</Link></main>;
  if (!data || !P) {
    return (
      <main className="wrap">
        <section className="card">
          <h2>{folder}</h2>
          <p>{progress ? `Зургийг бэлдэж байна… ${progress.done} / ${progress.total}` : 'Ачаалж байна…'}</p>
          {progress && <progress value={progress.done} max={progress.total} />}
          <p className="note">Эхний удаа нэг ангид 1 минут орчим болно. Дараа нь шууд нээгдэнэ.</p>
        </section>
      </main>
    );
  }

  const classId = data.state.classId;
  const taken = new Map(P.rows.filter((r) => r.status === 'confirmed').map((r) => [r.student!.id, r.index]));
  const open = P.rows.length - P.confirmed;
  const q = filter.trim().toLowerCase();
  const list = data.students.filter((s) => !q || fullName(s).toLowerCase().includes(q) || s.id.includes(q));

  async function runExport() {
    if (open && !confirm(`${open} бүлэг батлаагүй байна. Зөвхөн баталсан бүлгүүдийг хуулах уу?`)) return;
    setExporting(true); setResult(null);
    await queue.current;
    const res = await fetch(`${api}/export`, { method: 'POST' }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setExporting(false);
    if (!res?.ok) { setResult({ text: j?.error || 'Хуулж чадсангүй.', ok: false }); return; }
    setResult({ text: `${j.students} сурагчийн ${j.photos} зургийг хууллаа: ${j.dir}`, ok: true });
    if (latest.current) put({ ...latest.current, state: { ...latest.current.state, exported: { at: j.at, classId, files: [] } } });
  }

  /** Take back every answer in this folder at once. Splits, merges and removed photos stay. */
  const undoAll = () => {
    if (!confirm(`${P.confirmed} бүлгийн баталгааг бүгдийг нь буцаах уу? Бүлэглэлт, хассан зураг хэвээр үлдэнэ.`)) return;
    change((s) => ({ ...s, picks: {} }));
    setPicking(false); setEditing(null); setCur(0);
  };

  const nextRow = row && P.rows[row.index + 1];
  const whoBlock = (r: Row) => editing ? (
    <form className="rename" onSubmit={(e) => { e.preventDefault(); saveName(r.student!); }}>
      <label>Овог<input value={editing.last} onChange={(e) => setEditing({ ...editing, last: e.target.value })} maxLength={80} autoFocus /></label>
      <label>Нэр<input value={editing.first} onChange={(e) => setEditing({ ...editing, first: e.target.value })} maxLength={80} /></label>
      <div className="btns">
        <button className="btn primary" disabled={!editing.last.trim() && !editing.first.trim()}>Хадгалах</button>
        <button className="btn" type="button" onClick={() => setEditing(null)}>Болих</button>
      </div>
    </form>
  ) : (
    <>
      <p className="who">{fullName(r.student!) || '(нэргүй)'} <code>{r.student!.id}</code></p>
      <div className="acts">
        <button onClick={() => setEditing({ last: r.student!.last, first: r.student!.first })}>✎ Нэр засах</button>
        {nextRow?.student && <button onClick={() => swapNames(r, nextRow)} title="Жагсаалтын дараалал зөрсөн үед">⇄ Дараагийн бүлэгтэй нэр солих</button>}
      </div>
    </>
  );

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow"><Link href="/">← Бүх анги</Link></p>
          <h1>{folder}</h1>
        </div>
        <div className="tools">
          <label>Анги
            <select value={classId} onChange={(e) => { const v = e.target.value; change((s) => ({ ...s, classId: v })); setPicking(false); }}>
              <option value="">— сонгох —</option>
              {data.classes.map((c) => <option key={c.cls} value={c.cls}>{c.cls} ({c.count})</option>)}
            </select>
          </label>
          <span className={`save ${saved}`} role="status">{saved === 'ok' ? 'Хадгалсан' : saved === 'saving' ? 'Хадгалж байна…' : 'Хадгалж чадсангүй'}</span>
        </div>
      </header>

      <main className="wrap">
        <div className="stats">
          <div><b>{P.rows.length}</b><span>Бүлэг</span></div>
          <div className={open ? '' : 'good'}><b>{P.confirmed}</b><span>Баталсан</span></div>
          <div><b>{data.students.length}</b><span>Жагсаалтад</span></div>
          <div className={classId && P.missing.length ? 'warn' : ''}><b>{classId ? P.missing.length : '—'}</b><span>Зураггүй сурагч</span></div>
        </div>

        {!data.classes.length && <p className="msg bad">Сурагчдын жагсаалт алга. <Link href="/">Эхлээд Excel-ээ оруулна уу.</Link></p>}
        {!P.hasPoses && <p className="msg">Нүүрний чиглэлийг тодорхойлж чадаагүй тул зургийг авсан цагийн завсраар бүлэглэлээ. Бүлгүүдийг сайн шалгана уу.</p>}
        {P.twice.length > 0 && <p className="msg bad" role="alert">Нэг сурагч хоёр бүлэгт сонгогдсон байна: {P.twice.join(', ')}. Нэгийг нь засна уу.</p>}

        {row && (
          <section className="card current">
            <div className="nav">
              <button className="btn" onClick={() => { setCur(row.index - 1); setPicking(false); setEditing(null); }} disabled={row.index === 0} aria-label="Өмнөх бүлэг">◀</button>
              <h2>Бүлэг {row.index + 1} / {P.rows.length}</h2>
              <button className="btn" onClick={() => { setCur(row.index + 1); setPicking(false); setEditing(null); }} disabled={row.index === P.rows.length - 1} aria-label="Дараагийн бүлэг">▶</button>
              {row.photos.length !== 3 && <span className="tag warn">{row.photos.length} зураг</span>}
            </div>

            <div className="work">
            <div className="photos">
              {row.photos.map((p, j) => (
                <figure key={p.name}>
                  <button className="pic" onClick={() => setZoom(p.name)} title="Томруулах">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src(p.name)} alt={`${p.name}, ${pose(p)}`} />
                  </button>
                  <figcaption>
                    <span>{p.name} · {clock(p.time)}{pose(p) && ` · ${pose(p)}`}</span>
                    <span className="acts">
                      {j === 0 && row.index > 0 && <button onClick={() => { toggleBreak(p.name, true); setCur(row.index - 1); }}>⇡ Өмнөх сурагчтай нийлүүлэх</button>}
                      {j > 0 && <button onClick={() => toggleBreak(p.name, false)}>⟂ Эндээс шинэ сурагч</button>}
                      <button onClick={() => skipPhoto(row, p.name)}>✕ Хасах</button>
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>

            <div className="ask">
              {!classId ? <p>Эхлээд дээрээс энэ хавтасны ангийг сонгоно уу.</p>
                : picking ? (
                  <div className="picker">
                    <input autoFocus placeholder="Нэр эсвэл ID-аар хайх" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Сурагч хайх" />
                    <ul>
                      {list.map((s) => {
                        const at = taken.get(s.id), used = at !== undefined && at !== row.index;
                        return (
                          <li key={s.id}>
                            <button disabled={used} onClick={() => setPick(row, s.id)}>
                              <b>{fullName(s) || s.id}</b><code>{s.id}</code>{used && <i>бүлэг {at! + 1}-д сонгосон</i>}
                            </button>
                          </li>
                        );
                      })}
                      {!list.length && <li className="note">Олдсонгүй.</li>}
                    </ul>
                    <div className="btns">
                      <button className="btn" onClick={() => setPick(row, '')}>Сурагч биш (багш, туршилтын зураг)</button>
                      <button className="btn" onClick={() => { setPicking(false); setFilter(''); }}>Болих</button>
                    </div>
                  </div>
                ) : row.status === 'suggested' ? (
                  <>
                    <p className="q">Энэ сурагч мөн үү?</p>
                    {whoBlock(row)}
                    <div className="btns">
                      <button className="btn primary" onClick={() => setPick(row, row.student!.id)}>Тийм <kbd>Enter</kbd></button>
                      <button className="btn" onClick={() => setPicking(true)}>Үгүй, өөр сурагч <kbd>N</kbd></button>
                    </div>
                  </>
                ) : row.status === 'confirmed' ? (
                  <>
                    <p className="q ok">✓ Баталсан</p>
                    {whoBlock(row)}
                    <div className="btns">
                      <button className="btn" onClick={() => setPicking(true)}>Өөр сурагч сонгох</button>
                      <button className="btn" onClick={() => setPick(row, null)}>Баталгааг буцаах</button>
                    </div>
                  </>
                ) : row.status === 'not_student' ? (
                  <>
                    <p className="q">Сурагч биш гэж тэмдэглэсэн. Эдгээр зураг хуулагдахгүй.</p>
                    <div className="btns"><button className="btn" onClick={() => setPick(row, null)}>Буцаах</button></div>
                  </>
                ) : (
                  <>
                    <p className="q">Жагсаалтын сурагч дууссан. Энэ бүлгийн сурагчийг сонгоно уу.</p>
                    <div className="btns"><button className="btn primary" onClick={() => setPicking(true)}>Сурагч сонгох</button></div>
                  </>
                )}
            </div>
            </div>
          </section>
        )}

        <section className="card">
          <div className="head">
            <h2>Бүх бүлэг</h2>
            <button className="btn" disabled={!P.confirmed} onClick={undoAll}>Бүх баталгааг буцаах ({P.confirmed})</button>
          </div>
          <p className="note">Жагсаалтын дараалал зөрсөн бол нэг бүлгийг нөгөө дээр нь чирж тавихад хоёр сурагчийн нэр солигдоно. Зураг байрандаа үлдэнэ.</p>
          <div className="grid">
            {P.rows.map((r) => (
              <button key={r.key} className={`cell ${r.status}${r.index === row?.index ? ' on' : ''}${drag?.from === r.index ? ' dragging' : ''}${drag?.over === r.index ? ' over' : ''}${r.student && P.twice.includes(r.student.id) && r.status === 'confirmed' ? ' twice' : ''}`}
                draggable={!!r.student}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(r.index)); setDrag({ from: r.index, over: null }); }}
                onDragOver={(e) => { if (drag && r.student && drag.from !== r.index) { e.preventDefault(); if (drag.over !== r.index) setDrag({ ...drag, over: r.index }); } }}
                onDrop={(e) => { e.preventDefault(); if (drag) swapNames(P.rows[drag.from], r); setDrag(null); }}
                onDragEnd={() => setDrag(null)}
                onClick={() => { setCur(r.index); setPicking(false); setEditing(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src(r.key)} alt="" loading="lazy" />
                <span className="n">{r.index + 1}{r.photos.length !== 3 && <i> · {r.photos.length} зураг</i>}</span>
                <span className="s">{r.status === 'confirmed' ? '✓ ' : r.status === 'suggested' ? '? ' : ''}{r.status === 'not_student' ? 'Сурагч биш' : r.student ? fullName(r.student) || r.student.id : 'Сонгоогүй'}</span>
              </button>
            ))}
          </div>
        </section>

        {classId && P.missing.length > 0 && (
          <section className="card">
            <h2>Зураггүй сурагч ({P.missing.length})</h2>
            <p className="note">{P.missing.map((s) => fullName(s) || s.id).join(', ')}</p>
          </section>
        )}

        {P.skipped.length > 0 && (
          <section className="card">
            <h2>Хассан зураг ({P.skipped.length})</h2>
            <div className="grid">
              {P.skipped.map((p) => (
                <button key={p.name} className="cell" onClick={() => restorePhoto(p.name)} title="Буцааж оруулах">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src(p.name)} alt={p.name} loading="lazy" />
                  <span className="s">↺ Буцаах</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="card export">
          <div>
            <h2>Зураг нэмэх</h2>
            <p className="note">Хожим ирж зургаа авахуулсан сурагчийн зургийг энд нэмнэ (JPG, PNG). Зураг энэ ангийн хавтсанд хуулагдана; байгаа зураг солигдохгүй.</p>
          </div>
          <input ref={fileInput} type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" multiple hidden
            onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; addPhotos(f); }} />
          <button className="btn" disabled={adding?.busy} onClick={() => fileInput.current?.click()}>{adding?.busy ? 'Түр хүлээнэ үү…' : 'Зураг сонгох'}</button>
          {adding && <p className={adding.ok ? 'msg ok' : 'msg bad'} role="status">{adding.text}</p>}
          {progress && adding?.busy && <progress value={progress.done} max={progress.total} />}
        </section>

        <section className="card export">
          <div>
            <h2>Нэрлэж хуулах</h2>
            <p className="note">Баталсан бүлгийн зургийг <code>renamed/{classId || 'анги'}/PERSON_ID_1.jpg</code> гэж хуулна. Эх зураг хэвээр үлдэнэ.
              {data.state.exported && ` Сүүлд хуулсан: ${new Date(data.state.exported.at).toLocaleString('en-GB')}.`}</p>
          </div>
          <button className="btn primary" disabled={exporting || !classId || !taken.size || P.twice.length > 0} onClick={runExport}>
            {exporting ? 'Хуулж байна…' : `${taken.size} сурагчийн зургийг хуулах`}
          </button>
          {result && <p className={result.ok ? 'msg ok' : 'msg bad'} role="status">{result.text}</p>}
        </section>
      </main>

      {zoom && (
        <div className="zoom" role="dialog" aria-label="Томруулсан зураг" onClick={() => setZoom(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src(zoom, true)} alt={zoom} />
          <button className="btn">Хаах (Esc)</button>
        </div>
      )}
    </>
  );
}
