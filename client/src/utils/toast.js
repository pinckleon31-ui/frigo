/** Toast global — événement écouté par AppLayout (aucune dépendance externe). */
export function showToast(message) {
  window.dispatchEvent(new CustomEvent('stockai-toast', { detail: String(message) }));
}

export function onToast(handler) {
  const listener = (e) => handler(e.detail);
  window.addEventListener('stockai-toast', listener);
  return () => window.removeEventListener('stockai-toast', listener);
}
