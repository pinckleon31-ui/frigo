/**
 * Ticket de caisse — 100 % local :
 *  1. on prend en PHOTO le ticket (référence affichée) ;
 *  2. l'IA de VISION locale (Ollama qwen2.5vl:3b) lit la photo et retourne
 *     un JSON structuré — champs douteux signalés, jamais inventés ;
 *  3. validation ARTICLE PAR ARTICLE : nom, quantité, péremption (ou inconnue),
 *     emplacement, prix → « Ajouter au stock » / « Ignorer » / « Précédent » ;
 *  4. produit existant → lot supplémentaire ; nouveau → création proposée ;
 *  5. parcours conservés d'origine : codes-barres dans le navigateur + texte collé.
 */
import { useEffect, useRef, useState } from 'react';
import { ReceiptText, Check, X, Camera, ScanLine, Trash2, Sparkles, ChevronLeft } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

/** Parse local du texte collé (parcours d'origine — conservé). */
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

/** Lit les codes-barres d'une image (Chrome/Edge) — conservé. */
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

/** Réduction d'image avant envoi à l'IA locale (limite ~9 Mo). */
function downscaleImage(file, max = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format d’image non pris en charge.'));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

const norm = (s) =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

export default function Tickets() {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null); // dataURL (affichage)
  const [items, setItems] = useState(null); // flux texte/codes (existant)
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const fileRef = useRef(null);

  // ---- Flux IA (validation article par article) ----
  const [aiQueue, setAiQueue] = useState(null); // articles enrichis
  const [aiIndex, setAiIndex] = useState(0);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiError, setAiError] = useState(null); // erreur sur l'article courant
  const [aiSummary, setAiSummary] = useState({ added: [], ignored: [], errors: [] });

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

  // ================= Parcours 1 : texte + codes-barres (existant) =================
  async function analyze() {
    setScanning(true);
    try {
      const fromText = parseTicket(text);
      let fromPhoto = [];
      if (photo && fileRef.current?.files?.[0]) {
        fromPhoto = await codesFromImage(fileRef.current.files[0], products);
      }
      const merged = [...fromPhoto];
      for (const it of fromText) {
        if (!merged.some((m) => norm(m.label) === norm(it.label))) merged.push(it);
      }
      if (merged.length === 0) {
        showToast('Aucun article détecté — collez le texte du ticket ou utilisez l’analyse IA.');
        return;
      }
      const firstLoc = locations[0]?.id ?? '';
      setItems(
        merged.map((m) => ({
          ...m,
          location_id: firstLoc,
          expiry_date: '',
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

  // ================= Parcours 2 : analyse IA locale (vision) =================
  async function analyzeWithAI() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      showToast('Prenez d’abord la photo du ticket.');
      return;
    }
    setAiBusy(true);
    setAiError(null);
    try {
      const resized = await downscaleImage(file);
      const res = await apiSend('/api/ai/analyze-receipt', 'POST', { image: resized });
      const firstLoc = locations[0]?.id ?? '';
      setAiSummary({ added: [], ignored: [], errors: [] });
      setAiQueue(
        res.items.map((it) => ({
          ...it,
          status: 'pending', // pending | added | ignored
          created: false,
          form: {
            name: it.name,
            quantity: it.quantity,
            location_id: firstLoc,
            dateUnknown: true, // JAMAIS de date inventée par défaut
            expiry_date: '',
            price: it.line_total ?? it.unit_price ?? '',
          },
        }))
      );
      setAiIndex(0);
      showToast(`${res.items.length} article(s) lu(s) par ${res.model} — validez un par un.`);
    } catch (e) {
      showToast(e.message);
      setAiError(e.message);
    } finally {
      setAiBusy(false);
    }
  }

  function aiPatch(key, value) {
    setAiQueue((arr) =>
      arr.map((a, idx) => (idx === aiIndex ? { ...a, form: { ...a.form, [key]: value } } : a))
    );
  }

  function aiNext() {
    setAiError(null);
    setAiIndex((i) => i + 1);
  }

  function aiPrev() {
    setAiError(null);
    setAiIndex((i) => Math.max(0, i - 1));
  }

  function aiIgnore() {
    const art = aiQueue[aiIndex];
    if (art.status === 'ignored' || art.status === 'added') {
      aiNext();
      return;
    }
    setAiSummary((s) => ({ ...s, ignored: [...s.ignored, art.form.name] }));
    setAiQueue((arr) => arr.map((a, idx) => (idx === aiIndex ? { ...a, status: 'ignored' } : a)));
    aiNext();
  }

  /** Ajoute l'article courant — vérifie l'existence, crée le lot, avance. */
  async function aiAddCurrent() {
    const art = aiQueue[aiIndex];
    if (!art || art.status === 'added' || aiSaving) return; // anti double-ajout
    const f = art.form;
    setAiError(null);

    if (!f.name.trim() || f.name.trim().length < 2) {
      setAiError('Le nom du produit est obligatoire.');
      return;
    }
    const qty = Number(f.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setAiError('La quantité doit être un nombre supérieur à 0.');
      return;
    }
    if (!f.location_id) {
      setAiError('Choisissez un emplacement (Frigo, Placard, Cave…).');
      return;
    }
    if (!f.dateUnknown && !f.expiry_date) {
      setAiError('Renseignez une date ou laissez « Inconnue ».');
      return;
    }

    setAiSaving(true);
    try {
      const found = products.find((p) => norm(p.name) === norm(f.name));
      const payload = {
        location_id: Number(f.location_id),
        quantity: qty,
        price: f.price === '' || f.price == null ? undefined : Number(f.price),
        expiry_date: f.dateUnknown ? undefined : f.expiry_date,
      };
      let created = false;
      if (found) {
        // Produit déjà en base → identifiant récupéré, lot ajouté (aucun doublon)
        await apiSend('/api/lots', 'POST', { product_id: found.id, ...payload });
      } else {
        // Nouveau → le clic sur le bouton confirme la création proposée
        await apiSend('/api/products', 'POST', {
          name: f.name.trim(),
          min_threshold: 1,
          initial_quantity: qty,
          location_id: payload.location_id,
          price: payload.price,
          expiry_date: payload.expiry_date,
        });
        created = true;
      }
      // Marqué AVANT d'avancer : impossible d'ajouter deux fois
      setAiQueue((arr) =>
        arr.map((a, idx) => (idx === aiIndex ? { ...a, status: 'added', created } : a))
      );
      setAiSummary((s) => ({
        ...s,
        added: [...s.added, { name: f.name.trim(), created }],
        errors: s.errors.filter((e) => e.name !== f.name.trim()),
      }));
      notifyDataChanged();
      apiGet('/api/products').then(setProducts).catch(() => {});
      aiNext(); // automatique → article suivant
      showToast(created ? `✓ « ${f.name.trim()} » créé et ajouté.` : `✓ ${f.name.trim()} ajouté au stock.`);
    } catch (e) {
      setAiError(e.message);
      setAiSummary((s) => ({
        ...s,
        errors: [
          ...s.errors.filter((x) => x.name !== f.name.trim()),
          { name: f.name.trim(), message: e.message },
        ],
      }));
    } finally {
      setAiSaving(false);
    }
  }

  function resetAll() {
    setAiQueue(null);
    setAiIndex(0);
    setAiSummary({ added: [], ignored: [], errors: [] });
    setAiError(null);
    setItems(null);
    setText('');
    setPhoto(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  const defaultDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  };

  const aiFinished = aiQueue && aiIndex >= aiQueue.length;
  const current = aiQueue && !aiFinished ? aiQueue[aiIndex] : null;
  const currentProduct =
    current && products.find((p) => norm(p.name) === norm(current.form.name));

  return (
    <div className="page-layout is-single">
      <div className="view-content sa-page">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">100 % LOCAL</div>
            <h2>Ticket de caisse</h2>
            <p>
              Photo du ticket : l’IA de vision locale (Ollama) lit les articles, vous les
              validez un par un — ou détectez les codes-barres et collez le texte comme avant.
            </p>
          </div>
        </div>

        {/* ============ RÉSUMÉ FINAL (flux IA) ============ */}
        {aiFinished && (
          <section className="table-card" style={{ padding: 22, marginBottom: 16 }}>
            <div className="table-toolbar">
              <div>
                <h3>✅ Résumé du ticket</h3>
                <p>
                  {aiSummary.added.length} ajouté(s) · {aiSummary.ignored.length} ignoré(s) ·{' '}
                  {aiSummary.errors.length} erreur(s)
                </p>
              </div>
              <ReceiptText size={16} color="#4f8a69" />
            </div>

            {aiSummary.added.length > 0 && (
              <div className="sa-alert" style={{ background: 'var(--sage-soft)', marginBottom: 10 }}>
                <Check size={16} color="#4f8a69" />
                <div>
                  <b>Ajoutés au stock :</b>
                  <br />
                  <small>
                    {aiSummary.added.map((a) => `${a.name}${a.created ? ' (créé)' : ''}`).join(' · ')}
                  </small>
                </div>
              </div>
            )}
            {aiSummary.ignored.length > 0 && (
              <div className="sa-alert" style={{ background: 'var(--paper-2)', marginBottom: 10 }}>
                <X size={16} color="#6e776f" />
                <div>
                  <b>Ignorés :</b>
                  <br />
                  <small>{aiSummary.ignored.join(' · ')}</small>
                </div>
              </div>
            )}
            {aiSummary.errors.length > 0 && (
              <div className="sa-alert sa-alert--error" style={{ marginBottom: 10 }}>
                <div>
                  <b>Erreurs :</b>
                  <br />
                  <small>{aiSummary.errors.map((e) => `${e.name} → ${e.message}`).join(' · ')}</small>
                </div>
              </div>
            )}

            <div className="form-actions" style={{ marginTop: 6 }}>
              <button type="button" className="primary-button" onClick={resetAll}>
                <Camera size={15} /> Nouveau ticket
              </button>
            </div>
          </section>
        )}

        {/* ============ WIZARD : UN ARTICLE À LA FOIS (flux IA) ============ */}
        {current && (
          <section className="table-card" style={{ padding: 22, marginBottom: 16 }}>
            <div className="table-toolbar">
              <div>
                <h3>
                  Article {aiIndex + 1} sur {aiQueue.length}
                </h3>
                <p>
                  Validez chaque article individuellement — rien n’est importé automatiquement.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={aiPrev}
                  disabled={aiIndex === 0}
                >
                  <ChevronLeft size={15} /> Article précédent
                </button>
                <button type="button" className="secondary-button" onClick={resetAll}>
                  <X size={15} /> Abandonner
                </button>
              </div>
            </div>

            {/* progression */}
            <div className="shop-progress" style={{ marginBottom: 14 }}>
              <div className="shop-progress-track">
                <div
                  className="shop-progress-bar"
                  style={{
                    width: `${((aiSummary.added.length + aiSummary.ignored.length) / aiQueue.length) * 100}%`,
                  }}
                />
              </div>
              <small>
                {aiSummary.added.length + aiSummary.ignored.length} / {aiQueue.length} traité(s)
              </small>
            </div>

            {current.status === 'added' ? (
              <div className="sa-alert" style={{ background: 'var(--sage-soft)' }}>
                <Check size={16} color="#4f8a69" />
                <div>
                  <b>✓ « {current.form.name} » déjà ajouté au stock.</b>
                  <br />
                  <small>{current.created ? 'Produit créé.' : 'Lot ajouté au produit existant.'} Aucun double ajout possible.</small>
                </div>
              </div>
            ) : current.status === 'ignored' ? (
              <div className="sa-alert" style={{ background: 'var(--paper-2)' }}>
                <X size={16} color="#6e776f" />
                <div>
                  <b>Article ignoré.</b>
                  <br />
                  <small>Vous pouvez revenir en arrière pour le traiter.</small>
                </div>
              </div>
            ) : (
              <form
                className="profile-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  aiAddCurrent();
                }}
              >
                {current.uncertain?.length > 0 && (
                  <div className="sa-alert" style={{ background: 'var(--gold-soft)', marginBottom: 10 }}>
                    <small>
                      ⚠ Lecture incertaine pour : {current.uncertain.join(', ')} — vérifiez sur la
                      photo du ticket (rien n’a été inventé).
                    </small>
                  </div>
                )}

                <label>
                  Nom du produit {current.uncertain?.includes('name') && <span title="Lecture incertaine">⚠</span>}
                  <input
                    required
                    value={current.form.name}
                    onChange={(e) => aiPatch('name', e.target.value)}
                    autoFocus
                  />
                </label>

                <div className="form-two">
                  <label>
                    Quantité {current.uncertain?.includes('quantity') && <span title="Lecture incertaine">⚠</span>}
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      value={current.form.quantity}
                      onChange={(e) => aiPatch('quantity', e.target.value)}
                    />
                  </label>
                  <label>
                    Prix {current.form.price !== '' && current.form.price != null ? '€' : ''}
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={current.form.price}
                      onChange={(e) => aiPatch('price', e.target.value)}
                      placeholder={current.form.price === '' ? 'non lu sur le ticket' : ''}
                      disabled={current.uncertain?.some((u) => u === 'line_total' || u === 'unit_price') && current.form.price === ''}
                    />
                    <small>{current.line_total ? `Ligne : ${Number(current.line_total).toFixed(2)} €` : current.unit_price ? `Unitaire : ${Number(current.unit_price).toFixed(2)} €` : 'Non identifiable sur le ticket'}</small>
                  </label>
                </div>

                <div className="form-two">
                  <label>
                    Date de péremption
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <input
                        type="checkbox"
                        checked={current.form.dateUnknown}
                        onChange={(e) => aiPatch('dateUnknown', e.target.checked)}
                        aria-label="Date inconnue"
                      />
                      <small>Inconnue (jamais inventée — sera estimée selon la catégorie)</small>
                    </span>
                    <input
                      type="date"
                      value={current.form.expiry_date}
                      disabled={current.form.dateUnknown}
                      onChange={(e) => aiPatch('expiry_date', e.target.value)}
                      style={{ marginTop: 6 }}
                    />
                  </label>
                  <label>
                    Emplacement *
                    <select
                      required
                      value={current.form.location_id}
                      onChange={(e) => aiPatch('location_id', e.target.value)}
                    >
                      <option value="">— choisir —</option>
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.icon} {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <p className="sa-muted" style={{ fontSize: 12 }}>
                  {currentProduct
                    ? `Produit existant détecté (id ${currentProduct.id}) → un lot sera ajouté, aucun doublon.`
                    : 'Produit nouveau → sera créé avec ce nom au clic sur « Ajouter au stock ».'}
                </p>

                {aiError && <div className="sa-alert sa-alert--error">{aiError}</div>}

                <div className="form-actions">
                  <button type="button" className="secondary-button" onClick={aiIgnore}>
                    Ignorer
                  </button>
                  <button type="submit" className="primary-button" disabled={aiSaving}>
                    {aiSaving ? 'Enregistrement…' : 'Ajouter au stock'}
                  </button>
                </div>
              </form>
            )}

            {(current.status === 'added' || current.status === 'ignored') && (
              <div className="form-actions" style={{ marginTop: 12 }}>
                <button type="button" className="primary-button" onClick={aiNext}>
                  Article suivant →
                </button>
              </div>
            )}
          </section>
        )}

        {/* ============ ZONE D'ENTRÉE (parcours existant + lancement IA) ============ */}
        {!items && !aiQueue && (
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

            {photo && (
              <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="primary-button"
                  onClick={analyzeWithAI}
                  disabled={aiBusy}
                >
                  <Sparkles size={15} /> {aiBusy ? 'Lecture par l’IA…' : 'Analyser avec l’IA locale'}
                </button>
                <span className="sa-muted" style={{ fontSize: 11.5 }}>
                  Modèle de vision qwen2.5vl:3b sur votre PC — la photo ne quitte jamais l’ordinateur.
                </span>
              </div>
            )}
            {aiError && !aiQueue && (
              <div className="sa-alert sa-alert--error" style={{ marginTop: 10 }}>
                {aiError}
              </div>
            )}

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
              <button
                type="button"
                className="primary-button"
                onClick={analyze}
                disabled={scanning || (!text.trim() && !photo)}
              >
                <ScanLine size={15} /> {scanning ? 'Lecture…' : 'Détecter les articles'}
              </button>
              <span className="sa-muted" style={{ fontSize: 11.5, alignSelf: 'center' }}>
                Sans IA : les codes-barres de la photo sont lus dans le navigateur — rien ne quitte votre PC.
              </span>
            </div>
          </section>
        )}

        {/* ============ LISTE classique (texte/codes) — conservée ============ */}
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
                    <small>
                      {item.fromBarcode
                        ? '📱 code-barres'
                        : item.price != null
                          ? `${Number(item.price).toFixed(2)} €`
                          : ''}
                    </small>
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
                Date laissée vide → le serveur estime une durée selon la catégorie (jamais de lot
                sans surveillance). Ex. :{' '}
                <button
                  type="button"
                  className="quiet-button"
                  onClick={() =>
                    setItems((arr) => arr.map((it) => ({ ...it, expiry_date: it.expiry_date || defaultDate() })))
                  }
                >
                  remplir toutes les dates à +7 jours
                </button>
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
