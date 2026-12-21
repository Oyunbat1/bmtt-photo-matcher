import { execFile, spawn } from 'child_process';
import { constants as FS } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import { DATA_DIR, OUTPUT_DIR, PHOTOS_DIR } from './config';
import { cookies } from 'next/headers';
import { COOKIE, validToken } from './auth';
import { emptyState, fullName, plan, type Photo, type State, type Student } from './plan';

const run = promisify(execFile);
const IMG = /\.(jpe?g|png)$/i; // RAW files (.arw, .dng) are ignored on purpose
const natural = (a: string, b: string) => a.localeCompare(b, 'mn', { numeric: true, sensitivity: 'base' });
/** Safe as one file or folder name. Keeps Cyrillic. */
export const safe = (s: string) => s.trim().replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^[_.]+|_+$/g, '') || '_';

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJson(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data));
  await fs.rename(tmp, file);
}
const exists = (p: string) => fs.access(p).then(() => true, () => false);

/** API routes call this too, so they stay protected even if the proxy is changed. */
export async function signedIn() {
  return validToken((await cookies()).get(COOKIE)?.value);
}

/* ---------- students ---------- */

const studentsFile = path.join(DATA_DIR, 'students.json');
export const excelDir = path.join(DATA_DIR, 'excel');

export const getStudents = () => readJson<Student[]>(studentsFile, []);

export async function getClasses() {
  const n = new Map<string, number>();
  for (const s of await getStudents()) n.set(s.cls, (n.get(s.cls) || 0) + 1);
  return [...n].map(([cls, count]) => ({ cls, count })).sort((a, b) => natural(a.cls, b.cls));
}

/* Corrections to one class, made in the app: the order of the list and fixed names.
   Plain JSON in matcher-data/edits/<class>.json, so it is also easy to fix by hand. */
type Edits = { order: string[]; names: Record<string, { last: string; first: string }> };
const editsFile = (cls: string) => path.join(DATA_DIR, 'edits', `${safe(cls)}.json`);
const getEdits = async (cls: string): Promise<Edits> => ({ order: [], names: {}, ...(await readJson<Partial<Edits>>(editsFile(cls), {})) });

/** The class list as the app uses it: in the corrected order, with corrected names. */
export async function classStudents(cls: string) {
  const list = (await getStudents()).filter((s) => s.cls === cls);
  const e = await getEdits(cls);
  const at = new Map(e.order.map((id, i) => [id, i]));
  return list
    .map((s, i) => ({ s: e.names[s.id] ? { ...s, ...e.names[s.id] } : s, k: at.get(s.id) ?? e.order.length + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.s);
}

async function writeClassExcel(cls: string, list: Student[]) {
  const XLSX = await import('xlsx');
  // Only what matching needs. The national ID number is left out of these files.
  const rows = [['№', 'PERSON_ID', 'Анги', 'Овог', 'Нэр'], ...list.map((s, i) => [i + 1, s.id, s.cls, s.last, s.first])];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 5 }, { wch: 18 }, { wch: 8 }, { wch: 22 }, { wch: 22 }];
  const out = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(out, ws, safe(cls).slice(0, 31));
  await fs.mkdir(excelDir, { recursive: true });
  await fs.writeFile(path.join(excelDir, `${safe(cls)}.xlsx`), XLSX.write(out, { type: 'buffer', bookType: 'xlsx' }));
}

/** Save a new order and/or corrected names for one class. Unknown IDs are dropped. */
export async function saveClassEdits(cls: string, input: unknown) {
  const ids = new Set((await getStudents()).filter((s) => s.cls === cls).map((s) => s.id));
  if (!ids.size) throw new Error('Анги олдсонгүй.');
  const i = (input ?? {}) as Record<string, unknown>;
  const e = await getEdits(cls);
  if (Array.isArray(i.order)) e.order = [...new Set(i.order.filter((x): x is string => typeof x === 'string' && ids.has(x)))];
  if (i.names && typeof i.names === 'object') {
    for (const [id, v] of Object.entries(i.names as Record<string, unknown>)) {
      if (!ids.has(id)) continue;
      if (v === null) { delete e.names[id]; continue; } // back to the name from the school list
      const n = v as Record<string, unknown>;
      const clean = (x: unknown) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!clean(n.last) && !clean(n.first)) throw new Error('Нэр хоосон байж болохгүй.');
      e.names[id] = { last: clean(n.last), first: clean(n.first) };
    }
  }
  await writeJson(editsFile(cls), e);
  const list = await classStudents(cls);
  await writeClassExcel(cls, list);
  return list;
}

const cell = (v: unknown) => {
  if (typeof v === 'number' && Number.isInteger(v)) {
    // a number this long has already lost its last digits; a wrong ID is worse than no import
    if (!Number.isSafeInteger(v)) throw new Error('Хэт урт тоон ID байна. Excel дээр PERSON_ID баганыг текст болгоод дахин оруулна уу.');
    return BigInt(v).toString();
  }
  return String(v ?? '').trim();
};

/** Read the school's list (xlsx, xls, csv or Numbers) and split it into one Excel per class. */
export async function importStudents(buf: Buffer) {
  const XLSX = await import('xlsx');
  let wb;
  try { wb = XLSX.read(buf, { type: 'buffer' }); } catch { throw new Error('Файлыг уншиж чадсангүй.'); }

  for (const name of wb.SheetNames) {
    const grid = (XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' }) as unknown[][])
      .map((r) => r.map(cell));
    const hi = grid.findIndex((r) => r.some((h) => /^person_?id$/i.test(h)));
    if (hi < 0) continue;
    const H = grid[hi];
    const find = (...res: RegExp[]) => { for (const re of res) { const i = H.findIndex((h) => re.test(h)); if (i >= 0) return i; } return -1; };
    const iId = find(/^person_?id$/i);
    // In the ESIS export the class is the NAME column (1а, 12б ...)
    const iCls = find(/^анги$/i, /^class$/i, /^name$/i, /анги|class/i);
    const iLast = find(/^last_?name$/i, /^овог$/i);
    const iFirst = find(/^first_?name$/i, /^нэр$/i);
    if (iCls < 0) throw new Error('Ангийн багана (NAME эсвэл Анги) олдсонгүй.');

    const students: Student[] = [];
    const seen = new Set<string>(), dup = new Set<string>();
    for (const r of grid.slice(hi + 1)) {
      const id = r[iId];
      if (!id) continue;
      if (seen.has(id)) { dup.add(id); continue; }
      seen.add(id);
      students.push({ id, cls: (r[iCls] || 'ангигүй').toLowerCase(), last: iLast < 0 ? '' : r[iLast] || '', first: iFirst < 0 ? '' : r[iFirst] || '' });
    }
    if (!students.length) throw new Error('Сурагчийн мөр олдсонгүй.');

    await fs.rm(excelDir, { recursive: true, force: true });
    await fs.mkdir(excelDir, { recursive: true });
    const by = new Map<string, Student[]>();
    students.forEach((s) => by.set(s.cls, [...(by.get(s.cls) || []), s]));
    await writeJson(studentsFile, students);
    // corrections made in the app (order, names) survive a new upload of the list
    for (const cls of by.keys()) await writeClassExcel(cls, await classStudents(cls));
    return { students: students.length, classes: by.size, duplicates: dup.size };
  }
  throw new Error('PERSON_ID багана олдсонгүй.');
}

/* ---------- photo folders ---------- */

export async function listFolders() {
  try {
    const all = await fs.readdir(PHOTOS_DIR, { withFileTypes: true });
    return all.filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.')).map((d) => d.name).sort(natural);
  } catch { return []; }
}

/** The folder name exactly as it is on disk, or null. Stops path tricks like "../". */
export async function resolveFolder(name: string) {
  let want = name;
  try { want = decodeURIComponent(name); } catch {}
  want = want.normalize('NFC');
  return (await listFolders()).find((f) => f.normalize('NFC') === want) ?? null;
}

const listPhotos = async (folder: string) =>
  (await fs.readdir(path.join(PHOTOS_DIR, folder))).filter((f) => IMG.test(f) && !f.startsWith('.')).sort(natural);

const indexFile = (folder: string) => path.join(DATA_DIR, 'index', `${safe(folder)}.json`);
const stateFile = (folder: string) => path.join(DATA_DIR, 'state', `${safe(folder)}.json`);
const thumbDir = (folder: string) => path.join(DATA_DIR, 'thumbs', safe(folder));
export const thumbPath = (folder: string, file: string) => path.join(thumbDir(folder), `${file}.jpg`);
export const originalPath = (folder: string, file: string) => path.join(PHOTOS_DIR, folder, file);

export const getIndex = (folder: string) => readJson<{ photos: Photo[] } | null>(indexFile(folder), null);

/** The index, or null when photos were added to or removed from the folder since it was made. */
export async function freshIndex(folder: string) {
  const idx = await getIndex(folder);
  if (!idx) return null;
  const files = await listPhotos(folder);
  const known = new Set(idx.photos.map((p) => p.name));
  return files.length === known.size && files.every((f) => known.has(f)) ? idx : null;
}

export async function getState(folder: string): Promise<State> {
  const s = { ...emptyState(), ...(await readJson<Partial<State>>(stateFile(folder), {})) };
  if (!s.classId) {
    // "03_12а" names its class; "9ё-or-6а" does not.
    const hits = (await getClasses()).filter((c) => folder.toLowerCase().split(/[_\s]+/).includes(c.cls));
    if (hits.length === 1 && !/-or-/.test(folder)) s.classId = hits[0].cls;
  }
  return s;
}

export async function saveState(folder: string, input: unknown) {
  const i = (input ?? {}) as Record<string, unknown>;
  const idx = await getIndex(folder);
  const names = new Set(idx?.photos.map((p) => p.name));
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const old = await getState(folder);
  const next: State = {
    classId: typeof i.classId === 'string' ? i.classId : '',
    brk: Object.fromEntries(Object.entries(obj(i.brk)).filter(([k, v]) => names.has(k) && typeof v === 'boolean')) as Record<string, boolean>,
    skip: Array.isArray(i.skip) ? [...new Set(i.skip.filter((n): n is string => typeof n === 'string' && names.has(n)))] : [],
    picks: Object.fromEntries(Object.entries(obj(i.picks)).filter(([k, v]) => names.has(k) && typeof v === 'string')) as Record<string, string>,
    exported: old.exported, // only the export step changes this
  };
  if (next.classId && !(await getClasses()).some((c) => c.cls === next.classId)) next.classId = '';
  await writeJson(stateFile(folder), next);
  return next;
}

/** Add one photo (for example of a student who came late) to a class folder. Existing files are never replaced. */
export async function addPhoto(folder: string, fileName: string, buf: Buffer) {
  const base = path.basename(fileName.normalize('NFC')).replace(/[\\/:*?"<>|]+/g, '_').replace(/^\.+/, '');
  if (!IMG.test(base)) throw new Error(`${fileName}: зөвхөн JPG эсвэл PNG зураг нэмнэ.`);
  const jpg = buf[0] === 0xff && buf[1] === 0xd8, png = buf.subarray(0, 8).toString('latin1') === '\x89PNG\r\n\x1a\n';
  if (!jpg && !png) throw new Error(`${fileName}: зураг биш файл байна.`);
  const dir = path.join(PHOTOS_DIR, folder), ext = path.extname(base), stem = base.slice(0, -ext.length);
  for (let n = 1; n < 100; n++) {
    const name = n === 1 ? base : `${stem}_${n}${ext}`, dest = path.join(dir, name);
    const old = await fs.readFile(dest).catch(() => null);
    if (old && old.equals(buf)) return { name, added: false }; // the same photo is already here
    if (old) continue;
    await fs.writeFile(dest, buf, { flag: 'wx' });
    return { name, added: true };
  }
  throw new Error(`${fileName}: ийм нэртэй файл хэт олон байна.`);
}

/* ---------- indexing: thumbnails, capture time, head pose ---------- */

async function exifTime(file: string) {
  try {
    const exifr = (await import('exifr')).default;
    const x = await exifr.parse(file, ['DateTimeOriginal']);
    if (x?.DateTimeOriginal) return +new Date(x.DateTimeOriginal);
  } catch {}
  return (await fs.stat(file)).mtimeMs;
}

let posesBin: Promise<string | null> | null = null;
/** Compile tools/poses.swift once. Returns null when Swift is not available (then time gaps are used). */
function posesTool() {
  posesBin ??= (async () => {
    const bin = path.join(DATA_DIR, 'bin', 'poses'), src = path.join(process.cwd(), 'tools', 'poses.swift');
    try {
      if (process.platform !== 'darwin') return null;
      const [b, s] = await Promise.all([fs.stat(bin).catch(() => null), fs.stat(src)]);
      if (!b || b.mtimeMs < s.mtimeMs) {
        await fs.mkdir(path.dirname(bin), { recursive: true });
        await run('swiftc', ['-O', src, '-o', bin], { timeout: 180_000 });
      }
      return bin;
    } catch { return null; }
  })();
  return posesBin;
}

async function readPoses(folder: string, files: string[]) {
  const bin = await posesTool();
  const out = new Map<string, number | null>();
  if (!bin) return out;
  await new Promise<void>((done) => {
    const p = spawn(bin, [thumbDir(folder)]);
    let text = '';
    p.stdout.on('data', (d) => (text += d));
    p.on('error', () => done());
    p.on('close', () => {
      for (const line of text.split('\n')) {
        const [name, yaw] = line.split('\t');
        if (name && yaw && name.endsWith('.jpg')) out.set(name.slice(0, -4), yaw === 'null' ? null : Number(yaw));
      }
      done();
    });
    p.stdin.on('error', () => {});
    p.stdin.end(files.map((f) => `${f}.jpg`).join('\n') + '\n');
  });
  return out;
}

const busy = new Set<string>();
/** Do a small part of the work and say how far along we are. The page calls this until indexed is true. */
export async function indexStep(folder: string, batch = 8) {
  const files = await listPhotos(folder);
  if (busy.has(folder)) return { done: 0, total: files.length, indexed: false, wait: true };
  busy.add(folder);
  try {
    const sharp = (await import('sharp')).default;
    await fs.mkdir(thumbDir(folder), { recursive: true });
    const have = new Set(await fs.readdir(thumbDir(folder)));
    const todo = files.filter((f) => !have.has(`${f}.jpg`));
    const now = todo.slice(0, batch);
    await Promise.all(now.map(async (f) => {
      const tmp = thumbPath(folder, f) + '.tmp';
      await sharp(originalPath(folder, f)).rotate().resize(900, 900, { fit: 'inside' }).jpeg({ quality: 78 }).toFile(tmp);
      await fs.rename(tmp, thumbPath(folder, f));
    }));
    const done = files.length - todo.length + now.length;
    if (done < files.length) return { done, total: files.length, indexed: false };

    const poses = await readPoses(folder, files);
    const photos: Photo[] = [];
    for (const name of files) {
      const p: Photo = { name, time: await exifTime(originalPath(folder, name)) };
      if (poses.size) p.yaw = poses.get(name) ?? null;
      photos.push(p);
    }
    photos.sort((a, b) => a.time - b.time || natural(a.name, b.name));
    await writeJson(indexFile(folder), { photos });
    return { done, total: files.length, indexed: true };
  } finally {
    busy.delete(folder);
  }
}

/* ---------- overview and export ---------- */

export async function folderSummary(folder: string) {
  const [idx, state, total] = [await freshIndex(folder), await getState(folder), (await listPhotos(folder)).length];
  if (!idx) return { folder, total, indexed: false as const, classId: state.classId };
  const P = plan(idx.photos, state.classId ? await classStudents(state.classId) : [], state);
  return {
    folder, total, indexed: true as const, classId: state.classId,
    groups: P.rows.length, confirmed: P.confirmed, exported: state.exported?.at ?? null,
  };
}

const csvLine = (v: (string | number)[]) => v.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',');

/** Copy the confirmed photos to renamed/<class>/<PERSON_ID>_<n>.jpg. Originals are only read. */
export async function exportFolder(folder: string) {
  const idx = await freshIndex(folder), state = await getState(folder);
  if (!idx) throw new Error('Хавтасны зураг өөрчлөгдсөн байна. Хуудсыг дахин ачаална уу.');
  if (!state.classId) throw new Error('Ангиа сонгоно уу.');
  const students = await classStudents(state.classId);
  const P = plan(idx.photos, students, state);
  if (P.twice.length) throw new Error(`Нэг сурагч хоёр бүлэгт сонгогдсон байна: ${P.twice.join(', ')}`);
  const rows = P.rows.filter((r) => r.status === 'confirmed');
  if (!rows.length) throw new Error('Баталсан бүлэг алга.');

  const dir = path.join(OUTPUT_DIR, safe(state.classId));
  // remove what this folder exported last time, so a corrected export leaves no stale files
  if (state.exported) {
    const oldDir = path.join(OUTPUT_DIR, safe(state.exported.classId));
    for (const f of state.exported.files) if (f === path.basename(f)) await fs.rm(path.join(oldDir, f), { force: true });
  }
  const jobs = rows.flatMap((r) => r.photos.map((p, j) => ({
    r, p, n: j + 1, file: `${safe(r.student!.id)}_${j + 1}${path.extname(p.name).toLowerCase() || '.jpg'}`,
  })));
  const clash = [];
  for (const j of jobs) if (await exists(path.join(dir, j.file))) clash.push(j.file);
  if (clash.length) {
    await writeJson(stateFile(folder), { ...state, exported: undefined });
    throw new Error(`Эдгээр файл өөр хавтаснаас аль хэдийн гарсан байна: ${clash.slice(0, 5).join(', ')}${clash.length > 5 ? ' …' : ''}`);
  }

  await fs.mkdir(dir, { recursive: true });
  for (const j of jobs) {
    // FICLONE: on APFS the copy shares disk space with the original
    await fs.copyFile(originalPath(folder, j.p.name), path.join(dir, j.file), FS.COPYFILE_EXCL | FS.COPYFILE_FICLONE);
  }

  const lines = [csvLine(['class', 'person_id', 'name', 'photo_no', 'original_file', 'new_file', 'status'])];
  jobs.forEach((j) => lines.push(csvLine([state.classId, j.r.student!.id, fullName(j.r.student!), j.n, j.p.name, j.file, 'confirmed'])));
  P.rows.filter((r) => r.status !== 'confirmed').forEach((r) => r.photos.forEach((p) =>
    lines.push(csvLine(['', '', '', '', p.name, '', r.status === 'not_student' ? 'NOT_STUDENT' : 'UNASSIGNED']))));
  P.skipped.forEach((p) => lines.push(csvLine(['', '', '', '', p.name, '', 'SKIPPED'])));
  P.missing.forEach((s) => lines.push(csvLine([s.cls, s.id, fullName(s), 0, '', '', 'NO_PHOTO'])));
  const mapping = `mapping_${safe(folder)}.csv`;
  await fs.writeFile(path.join(dir, mapping), '\ufeff' + lines.join('\r\n'));

  const exported = { at: new Date().toISOString(), classId: state.classId, files: [...jobs.map((j) => j.file), mapping] };
  await writeJson(stateFile(folder), { ...state, exported });
  return { dir, photos: jobs.length, students: rows.length, mapping, at: exported.at };
}
