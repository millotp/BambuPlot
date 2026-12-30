/* What this browser keeps: the handwriting and the pen settings */
export function readSaved(key: string): unknown {
  try{ return JSON.parse(localStorage.getItem(key) ?? 'null'); }catch{ return null; } // nothing readable
}
export function save(key: string, value: unknown): boolean {
  try{ localStorage.setItem(key, JSON.stringify(value)); return true; }catch{ return false; } // storage full or blocked
}
