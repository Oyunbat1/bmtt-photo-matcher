import path from 'path';

export const ROOT = process.env.BMTT_ROOT || path.resolve(process.cwd(), '..');
export const PHOTOS_DIR = path.join(ROOT, 'classes'); // one folder per class, read only
export const DATA_DIR = path.join(ROOT, 'matcher-data'); // student lists, thumbnails, progress
export const OUTPUT_DIR = path.join(ROOT, 'renamed'); // renamed copies
