import { useEffect, useRef, useState } from 'react';
import { ReceiptText, Check, X, Camera, ScanLine, Trash2 } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

/**
 * Ticket de caisse — 100 % local :
 *  1. on prend en PHOTO le ticket (référence affichée) ;
 *  2. les codes-barres imprimés sur le photo sont lus dans le navigateur
 *     (BarcodeDetector) et rattachés aux produits connus ;
 *  3. on colle le texte du ticket pour le reste (parse local) ;
 *  4. interface finale : par article → quantité, emplacement, date de péremption ;
 *  5. « Tout importer » → un lot réel par article (date absente = estimée serveur).
 */
function parseTicket(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];
  for (const line of lines) {
    const m = line.match(/^(.+?)\s+(?:x\s*(\d+)\s+)?(\d+[.,]\d{2})\s*(?:€|EUR)?$/i);
    if (!m) continue;
    const label = m[1].replace(/\s{2,}/g, ' ').trim();
    if (!label || label.length < 2) continue;
    if (/^(TOTAL|TVA|CB|ESPECES|REMISE|MONNAIE|RENDU|REGLAGE|CARTE)/i.test(label)) continue;
    const qty = m[2] ? Number(m[2]) : 1;
    const price = Number(m[3].replace(',', '.'));
    if (!Number.isFinite(price) || price <= 0) continue;
    items.push({ label, quantity: qty, price, checked: true });
  }
  return items;
}

/** Lit les codes-barres d'une image (Chrome/Edge) et les rattache aux produits. */
async function codesFromImage(file, products) {
  if (!('BarcodeDetector' in window)) return [];
  try {
    const bmp = await createImageBitmap(file);
    const detector = new window.BarcodeDetector();
    const codes = await detector.detect(bmp);
    bmp.close?.();
    const out = [];
    const seen = new Set();
    for (const c of codes) {
      const value = String(c.rawValue ?? '').trim();
      if (!value || seen.has(value)) continue;
      seen.add(value);
      const p = products.find((x) => String(x.barcode ?? '') === value);
      if (p && !out.some((i) => i.label === p.name)) {
        out.push({ label: p.name, quantity: 1, price: null, checked: true, fromBarcode: true });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export default function Tickets() {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null); // dataURL
  const [items, setItems] = useState(null);
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    apiGet('/api/locations').then(setLocations).catch(() => {});
    apiGet('/api/products').then(setProducts).catch(() => {});
  }, []);

  function onPhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhoto(reader.result);
    reader.readAsDataURL(file);
  }

  async function analyze() {
    setScanning(true);
    try {
      const fromText = parseTicket(text);
      let fromPhoto = [];
      if (photo && fileRef.current?.files?.[0]) {
        fromPhoto = await codesFromImage(fileRef.current.files[0], products);
      }
      // Fusion : texte + codes-barres (sans doublon de nom)
      const merged = [...fromPhoto];
      for (const it of fromText) {
        const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!merged.some((m) => norm(m.label) === norm(it.label))) merged.push(it);
      }
      if (merged.length === 0) {
        showToast('Aucun article détecté — collez le texte du ticket (« Produit 2,49 »).');
        return;
      }
      const firstLoc = locations[0]?.id ?? '';
      setItems(
        merged.map((m) => ({
          ...m,
          location_id: firstLoc,
          expiry_date: '', // vide = estimée par le serveur selon la catégorie
        }))
      );
      showToast(`${merged.length} article(s) détecté(s) — vérifiez puis validez.`);
    } finally {
      setScanning(false);
    }
  }

  function patch(i, key, value) {
    setItems((arr) => arr.map((it, idx) => (idx === i ? { ...it, [key]: value } : it)));
  }

  async function importAll() {
    const chosen = items.filter((i) => i.checked);
    if (chosen.length === 0) {
      showToast('Cochez au moins un article.');
      return;
    }
    setBusy(true);
    let ok = 0;
    let ko = 0;
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    for (const item of chosen) {
      try {
        const found = products.find(
          (p) => norm(p.name) === norm(item.label) || norm(p.name).includes(norm(item.label))
        );
        if (found) {
          await apiSend('/api/lots', 'POST', {
            product_id: found.id,
            location_id: Number(item.location_id) || undefined,
            quantity: item.quantity,
            price: item.price ?? undefined,
            expiry_date: item.expiry_date || undefined,
          });
        } else {
          await apiSend('/api/products', 'POST', {
            name: item.label,
            min_threshold: 1,
            initial_quantity: item.quantity,
            location_id: Number(item.location_id) || undefined,
            price: item.price ?? undefined,
            expiry_date: item.expiry_date || undefined,
          });
        }
        ok += 1;
      } catch {
        ko += 1;
      }
    }
    setBusy(false);
    setItems(null);
    setText('');
    setPhoto(null);
    if (fileRef.current) fileRef.current.value = '';
    showToast(`${ok} article(s) importé(s)${ko ? ` · ${ko} échec(s)` : ''}.`);
    notifyDataChanged();
  }

  const defaultDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  };

  return (
    <div className="page-layout is-single">
      <div className="view-content sa-page">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">100 % LOCAL</div>
            <h2>Ticket de caisse</h2>
            <p>
              Photo du ticket + texte : les articles sont détectés sur votre PC, vous choisissez l’emplacement et la
              date, puis tout part au stock.
            </p>
          </div>
        </div>

        {!items && (
          <section className="table-card" style={{ padding: 22, marginBottom: 16 }}>
            <div className="ticket-drop">
              <button type="button" className="secondary-button" onClick={() => fileRef.current?.click()}>
                <Camera size={15} /> {photo ? 'Changer la photo du ticket' : 'Prendre / choisir la photo du ticket'}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={onPhoto}
                style={{ display: 'none' }}
                aria-label="Photo du ticket"
              />
              {photo && <img src={photo} alt="Ticket de caisse" className="ticket-photo" />}
            </div>

            <label className="ticket-label" style={{ marginTop: 14 }}>
              Texte du ticket (collez le reçu pour les articles sans code-barres)
              <textarea
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'Exemple :\nTOMATES GRAPPE 2,49\nLAIT DEMI-ECREME x2 2,18\nPAIN COMPLET 1,90\nTOTAL 6,57'}
              />
            </label>

            <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              <button type="button" className="primary-button" onClick={analyze} disabled={scanning || (!text.trim() && !photo)}>
                <ScanLine size={15} /> {scanning ? 'Lecture…' : 'Détecter les articles'}
              </button>
              <span className="sa-muted" style={{ fontSize: 11.5, alignSelf: 'center' }}>
                Les codes-barres de la photo sont lus dans le navigateur — rien ne quitte votre PC.
              </span>
            </div>
          </section>
        )}

        {items && (
          <section className="table-card">
            <div className="table-toolbar">
              <div>
                <h3>{items.length} article(s) — vérifiez avant import</h3>
                <p>Par article : quantité, emplacement de rangement, date de péremption.</p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="secondary-button" onClick={() => setItems(null)}>
                  <X size={15} /> Recommencer
                </button>
                <button type="button" className="primary-button" onClick={importAll} disabled={busy}>
                  <Check size={15} /> {busy ? 'Import…' : 'Tout importer au stock'}
                </button>
              </div>
            </div>

            <div className="ticket-items">
              <div className="ticket-row ticket-head">
                <span />
                <span>ARTICLE</span>
                <span>QTÉ</span>
                <span>RANGER DANS</span>
                <span>PÉREMPTION</span>
                <span />
              </div>
              {items.map((item, i) => (
                <div className={'ticket-row' + (item.checked ? '' : ' off')} key={i}>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => patch(i, 'checked', e.target.checked)}
                    aria-label={`Importer ${item.label}`}
                  />
                  <div>
                    <b>{item.label}</b>
                    <small>{item.fromBarcode ? '📱 code-barres' : item.price != null ? `${Number(item.price).toFixed(2)} €` : ''}</small>
                  </div>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={item.quantity}
                    onChange={(e) => patch(i, 'quantity', Number(e.target.value))}
                    aria-label={`Quantité de ${item.label}`}
                  />
                  <select
                    value={item.location_id}
                    onChange={(e) => patch(i, 'location_id', e.target.value)}
                    aria-label={`Emplacement pour ${item.label}`}
                  >
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.icon} {l.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={item.expiry_date}
                    onChange={(e) => patch(i, 'expiry_date', e.target.value)}
                    aria-label={`Date de péremption de ${item.label}`}
                  />
                  <button
                    type="button"
                    className="icon-button small"
                    onClick={() => setItems((arr) => arr.filter((_, idx) => idx !== i))}
                    aria-label={`Retirer ${item.label}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <p className="sa-muted" style={{ fontSize: 11.5, padding: '10px 4px 0' }}>
                Date laissée vide → le serveur estime une durée selon la catégorie (jamais de lot sans surveillance).
                Ex. : <button type="button" className="quiet-button" onClick={() => setItems((arr) => arr.map((it) => ({ ...it, expiry_date: it.expiry_date || defaultDate() })))}>remplir toutes les dates à +7 jours</button>
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
