import type { DocFile } from '../types';
import { uid } from './util';

export const MAX_DOC_CHARS = 8000;
export const MAX_FILE_BYTES = 2_000_000;

const TEXT_EXT = ['.txt', '.md', '.markdown', '.csv', '.json', '.log', '.yml', '.yaml'];

export function isTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (file.type === 'application/json') return true;
  const name = file.name.toLowerCase();
  return TEXT_EXT.some((ext) => name.endsWith(ext));
}

export async function fileToDoc(file: File): Promise<DocFile> {
  const base = {
    id: uid(),
    name: file.name,
    size: file.size,
    addedAt: Date.now(),
  };
  if (isTextFile(file)) {
    let text = '';
    try {
      text = (await file.text()).slice(0, MAX_DOC_CHARS);
    } catch {
      text = '';
    }
    return { ...base, kind: 'text', text };
  }
  return { ...base, kind: 'other', text: '' };
}
