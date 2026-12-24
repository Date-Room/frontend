/** Room IDs are six letters/digits; pasted text may carry spaces or dashes. */
export function cleanCode(v: string): string {
  return v.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6);
}

export function cleanPin(v: string): string {
  return v.replace(/[^\d]/g, "").slice(0, 4);
}
