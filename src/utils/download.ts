export function downloadText(filename: string, text: string, doc: Document, mime = 'application/json'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = doc.body.createEl('a', { cls: 'crt-download-link' }, link => {
    link.href = url;
    link.download = filename;
  });
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
