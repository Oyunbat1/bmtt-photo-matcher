# BMTT photo matcher

Local Next.js app that matches each student's photos to their PERSON_ID, one class at a time.
Photos and student data never leave this Mac and are never committed.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3210 and sign in with `APP_USER` / `APP_PASSWORD` from `.env.local`
(copy `.env.example` if the file is missing).

## Folders (all beside this app, outside git)

| Folder | What |
|---|---|
| `../classes/<folder>/` | Photos, one folder per class. Only read. RAW files are ignored. |
| `../matcher-data/` | Imported student list, one Excel per class, previews, saved answers. |
| `../renamed/<class>/` | Result: `PERSON_ID_1.jpg` ... and `mapping_<folder>.csv`. |

## How it works

1. Upload the school list (xlsx, xls, csv or Numbers). It is split into one Excel per class. The national ID column is not kept.
2. Open a class folder and choose its class.
3. Photos are grouped per student: a photo facing the camera starts a new student (head pose is read locally with Apple Vision, `tools/poses.swift`). Without Swift, groups split on time gaps over 8 seconds.
4. For each group the next student in list order is suggested. Answer Yes (Enter) or No (N) and pick the right one. Split, merge or drop photos when a group is wrong.
5. "Copy" writes the confirmed groups to `../renamed/`. Originals are never changed.

## Fixing a list that does not match the photos

- **Two students in the wrong order**: in "Бүх бүлэг", drag one group onto the other, or use "⇄ Дараагийн бүлэгтэй нэр солих". The two names trade places; photos stay where they are.
- **A wrong name**: "✎ Нэр засах" under the student's name.
- **A student who came late**: "Зураг нэмэх" at the bottom copies their photos into the class folder. They are grouped by capture time, usually at the end.

Order and name corrections are saved per class in `../matcher-data/edits/<class>.json`
(`order`: person IDs, `names`: person ID → `last` / `first`), and the class Excel is rewritten to match.

## Test

```bash
npm test
```
