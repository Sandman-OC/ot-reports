// Dates and files the OT saves, shared by the store's screens.

/** Today, or the given day, as YYYY-MM-DD on this computer's clock. */
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Hands the OT a file to save. Backups go to storage the practice approves; the app cannot see where. */
export function saveFile(name: string, text: string, type = 'application/octet-stream') {
  saveBlob(name, new Blob([text], { type }));
}

/** Hands the OT a file to save from its bytes. */
export function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Some browsers start the download after the click returns; revoking at once can cancel it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
