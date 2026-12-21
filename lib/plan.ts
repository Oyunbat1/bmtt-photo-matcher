// Pure matching logic, shared by the browser and the server.

export type Photo = { name: string; time: number; yaw?: number | null };
export type Student = { id: string; cls: string; last: string; first: string };
export type State = {
  classId: string;
  brk: Record<string, boolean>; // photo name -> forced "starts a new student" (true) or "same student" (false)
  skip: string[]; // photo names left out
  picks: Record<string, string>; // first photo of a group -> person ID; '' = not a student
  exported?: { at: string; classId: string; files: string[] };
};
export type Row = {
  index: number;
  key: string;
  photos: Photo[];
  student: Student | null;
  status: 'confirmed' | 'suggested' | 'none' | 'not_student';
};

export const emptyState = (): State => ({ classId: '', brk: {}, skip: [], picks: {} });

const GAP_MS = 8000;
const isFront = (p: Photo) => p.yaw != null && Math.abs(p.yaw) < 0.6;

/** Does photo i start a new student? Each student is shot facing the camera first, then in profile. */
export function autoBreak(use: Photo[], i: number, hasPoses: boolean): boolean {
  if (i === 0) return true;
  const x = use[i], p = use[i - 1], gap = x.time - p.time;
  if (!hasPoses) return gap > GAP_MS;
  if (isFront(x)) return !isFront(p) || gap > GAP_MS;
  return x.yaw == null && p.yaw == null && gap > 20000;
}

export function plan(photos: Photo[], students: Student[], state: State) {
  const skipSet = new Set(state.skip);
  const use = photos.filter((p) => !skipSet.has(p.name));
  const skipped = photos.filter((p) => skipSet.has(p.name));
  const hasPoses = photos.some((p) => p.yaw != null);

  const groups: Photo[][] = [];
  use.forEach((p, i) => {
    const b = i === 0 ? true : p.name in state.brk ? state.brk[p.name] : autoBreak(use, i, hasPoses);
    if (b) groups.push([]);
    groups[groups.length - 1].push(p);
  });

  const at = new Map(students.map((s, i) => [s.id, i]));
  const manual = new Set(groups.map((g) => state.picks[g[0].name]).filter(Boolean));
  let last = -1;
  const offered = new Set<string>();
  const rows: Row[] = groups.map((g, index) => {
    const key = g[0].name;
    if (key in state.picks) {
      const id = state.picks[key];
      if (id === '') return { index, key, photos: g, student: null, status: 'not_student' };
      const k = at.get(id);
      if (k !== undefined) {
        last = k;
        return { index, key, photos: g, student: students[k], status: 'confirmed' };
      }
      // a pick from another class list: ignore it
    }
    let k = last + 1;
    while (k < students.length && manual.has(students[k].id)) k++;
    // past the end of the list (a student who came back later): offer whoever still has no photos
    if (k >= students.length) k = students.findIndex((s) => !manual.has(s.id) && !offered.has(s.id));
    else last = k;
    if (k >= 0 && k < students.length && !offered.has(students[k].id)) {
      offered.add(students[k].id);
      return { index, key, photos: g, student: students[k], status: 'suggested' };
    }
    return { index, key, photos: g, student: null, status: 'none' };
  });

  const count = new Map<string, number>();
  rows.forEach((r) => {
    if (r.status === 'confirmed') count.set(r.student!.id, (count.get(r.student!.id) || 0) + 1);
  });
  const twice = [...count].filter(([, n]) => n > 1).map(([id]) => id);
  const got = new Set(rows.filter((r) => r.status === 'confirmed').map((r) => r.student!.id));
  const missing = students.filter((s) => !got.has(s.id));
  const confirmed = rows.filter((r) => r.status === 'confirmed' || r.status === 'not_student').length;
  return { rows, use, skipped, twice, missing, confirmed, hasPoses };
}

export const fullName = (s: Student) => [s.last, s.first].filter(Boolean).join(' ');
