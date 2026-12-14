/** Événement « les données ont changé » — les compteurs (alertes…) se rafraîchissent. */
export function notifyDataChanged() {
  window.dispatchEvent(new CustomEvent('stockai-data-changed'));
}

export function onDataChanged(handler) {
  const listener = () => handler();
  window.addEventListener('stockai-data-changed', listener);
  return () => window.removeEventListener('stockai-data-changed', listener);
}
