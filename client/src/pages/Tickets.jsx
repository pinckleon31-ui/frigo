import { useState } from 'react';
import { ReceiptText, Check, X } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

/**
 * Tickets de caisse — analyse locale du texte collé.
 * Aucun service cloud : le parsing se fait dans le navigateur/serveur local.
 */
function parseTicket(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];
  for (const line of lines) {
    // Patterns typiques : "NOM PRODUIT 2,49 €" / "NOM 1.99" / "NOM x2 3,98"
    const m = line.match(/^(.+?)\s+(?:x\s*(\d+)\s+)?(\d+[.,]\d{2})\s*(?:€|EUR)?$/i);
    if (!m) continue;
    const label = m[1].replace(/\s{2,}/g, ' ').trim();
    if (!label || label.length < 2) continue;
    if (/^(TOTAL|TVA|CB|ESPECES|REMISE|MONNAIE|RENDU)/i.test(label)) continue;
    const qty = m[2] ? Number(m[2]) : 1;
    const price = Number(m[3].replace(',', '.'));
    if (!Number.isFinite(price) || price <= 0) continue;
    items.push({ label, quantity: qty, price, checked: true });
  }
  return items;
}

export default function Tickets() {
  const [text, setText] = useState('');
  const [items, setItems] = useState(null);
  const [locationId, setLocationId] = useState('');
  const [locations, setLocations] = useState([]);
  const [busy, setBusy] = useState(false);

  async function ensureLocations() {
    if (locations.length === 0) {
      const locs = await apiGet('/api/locations');
      setLocations(locs);
      if (!locationId && locs[0]) setLocationId(String(locs[0].id));
      return locs;
    }
    return locations;
  }

  async function analyze() {
    await ensureLocations();
    const parsed = parseTicket(text);
    if (parsed.length === 0) {
      showToast('Aucune ligne reconnue — collez le ticket au format « Produit 2,49 ».');
      return;
    }
    setItems(parsed);
    showToast(`${parsed.length} article(s) détecté(s) — vérifiez puis validez.`);
  }

  function toggle(i) {
    setItems((arr) => arr.map((it, idx) => (idx === i ? { ...it, checked: !it.checked } : it)));
  }

  async function importAll() {
    const locs = await ensureLocations();
    const loc = locs.find((l) => String(l.id) === locationId) ?? locs[0];
    if (!loc) {
      showToast('Choisissez un emplacement de rangement.');
      return;
    }
    setBusy(true);
    let ok = 0;
    let ko = 0;
    for (const item of items.filter((i) => i.checked)) {
      try {
        // Produit existant ? (recherche approximative par nom)
        const products = await apiGet('/api/products');
        const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const found = products.find((p) => norm(p.name) === norm(item.label) || norm(p.name).includes(norm(item.label)));
        if (found) {
          await apiSend('/api/lots', 'POST', {
            product_id: found.id,
            location_id: loc.id,
            quantity: item.quantity,
            price: item.price,
          });
        } else {
          await apiSend('/api/products', 'POST', {
            name: item.label,
            min_threshold: 1,
            initial_quantity: item.quantity,
            location_id: loc.id,
            price: item.price,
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
    showToast(`${ok} article(s) importé(s) vers ${loc.name}${ko ? ` · ${ko} échec(s)` : ''}.`);
    notifyDataChanged();
  }

  return (
    <div className="page-layout is-single">
      <div className="view-content sa-page">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">IMPORT LOCAL</div>
            <h2>Tickets de caisse</h2>
            <p>Collez le texte d’un ticket : les articles sont détectés localement, vous validez, ils vont au stock.</p>
          </div>
        </div>

        <section className="table-card" style={{ padding: 22, marginBottom: 16 }}>
          <label className="ticket-label">
            Texte du ticket *
            <textarea
              rows={7}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'Exemple :\nTOMATES GRAPPE 2,49\nLAIT DEMI-ECREME x2 2,18\nPAIN COMPLET 1,90\nTOTAL 6,57'}
            />
          </label>
          <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
            <button type="button" className="primary-button" onClick={analyze} disabled={!text.trim()}>
              <ReceiptText size={15} /> Analyser le ticket
            </button>
            <label className="inline-select">
              Ranger dans :
              <select value={locationId} onChange={(e) => setLocationId(e.target.value)} onFocus={ensureLocations}>
                <option value="">— choisir —</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.icon} {l.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {items && (
          <section className="table-card">
            <div className="table-toolbar">
              <div>
                <h3>{items.length} article(s) détecté(s)</h3>
                <p>Décochez ce que vous ne voulez pas importer.</p>
              </div>
              <button type="button" className="primary-button" onClick={importAll} disabled={busy}>
                <Check size={15} /> {busy ? 'Import…' : 'Importer la sélection'}
              </button>
            </div>
            <div className="data-list">
              {items.map((item, i) => (
                <div className="data-row" key={i}>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => toggle(i)}
                    aria-label={`Sélectionner ${item.label}`}
                  />
                  <div>
                    <b>{item.label}</b>
                    <small>quantité {item.quantity}</small>
                  </div>
                  <span className="row-value">{item.price.toFixed(2)} €</span>
                  <button type="button" className="icon-button small" onClick={() => setItems((a) => a.filter((_, idx) => idx !== i))} aria-label="Retirer">
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
