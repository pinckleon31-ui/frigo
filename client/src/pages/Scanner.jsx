import { useEffect, useRef, useState } from 'react';
import { ScanLine, Camera, Search, Globe, Check } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

/** Formats supportés par BarcodeDetector (caméra) — inclut les QR codes. */
const DETECTOR_FORMATS = [
  'ean_13', 'ean_8', 'upc_a', 'upc_e',
  'code_128', 'code_39', 'code_93', 'itf',
  'qr_code', 'data_matrix', 'pdf417',
];

const EMPTY_STOCK = { quantity: '', expiry_date: '', location_id: '' };
const EMPTY_META = { name: '', brand: '', category: '', unit: '' };

/**
 * Scanner — code-barres ET QR code à la caméra, recherche locale en priorité,
 * Open Food Facts facultatif, puis saisie des infos de stock (quantité,
 * péremption, emplacement) avant tout enregistrement.
 */
export default function Scanner() {
  const [barcode, setBarcode] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraSupported] = useState(
    () => 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia
  );
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [lastCode, setLastCode] = useState(null);

  // mode : null (repos) | 'found' (produit connu) | 'unknown' (code inconnu)
  const [mode, setMode] = useState(null);
  const [foundProduct, setFoundProduct] = useState(null);
  const [creating, setCreating] = useState(null); // {barcode}
  const [meta, setMeta] = useState({ ...EMPTY_META }); // nom/marque/catégorie (inconnu)
  const [linkTo, setLinkTo] = useState('');
  const [stock, setStock] = useState({ ...EMPTY_STOCK });
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null); // confirmation après ajout
  const [off, setOff] = useState({ state: 'idle', message: '' }); // Open Food Facts
  // Diagnostic caméra : visible à l'écran pour savoir exactement ce qui bloque
  const [diag, setDiag] = useState({
    detectOk: 0,
    detectKo: 0,
    lastDetectError: '',
    playing: false,
  });

  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    apiGet('/api/products').then(setProducts).catch(() => {});
    apiGet('/api/locations').then(setLocations).catch(() => {});
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }

  function resetForms() {
    setStock({ ...EMPTY_STOCK });
    setMeta({ ...EMPTY_META });
    setFormError(null);
    setDone(null);
    setOff({ state: 'idle', message: '' });
    setLinkTo('');
  }

  /** Recherche du code : d'abord dans la base StockAI, sinon modale de création. */
  async function lookup(code) {
    const clean = String(code).trim();
    if (!clean) return;
    setLastCode(clean);
    setFormError(null);
    setDone(null);
    try {
      const list = products.length ? products : await apiGet('/api/products');
      setProducts(list);
      const found = list.find((p) => String(p.barcode ?? '') === clean);
      if (found) {
        stopCamera();
        setFoundProduct(found);
        setStock({ ...EMPTY_STOCK, location_id: '' });
        setMode('found');
        showToast(`✓ ${found.name} — code ${clean} reconnu.`);
      } else {
        stopCamera();
        setCreating({ barcode: clean });
        setMeta({ ...EMPTY_META });
        setStock({ ...EMPTY_STOCK });
        setOff({ state: 'idle', message: '' });
        setLinkTo('');
        setMode('unknown');
      }
    } catch (e) {
      showToast(e.message);
    }
  }

  /** Recherche facultative sur Open Food Facts (jamais obligatoire). */
  async function lookupOff() {
    if (!creating) return;
    setOff({ state: 'loading', message: 'Recherche sur Open Food Facts…' });
    try {
      const res = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
          creating.barcode
        )}.json?fields=product_name,product_name_fr,brands,categories,quantity`,
        { headers: { Accept: 'application/json' } }
      );
      const data = await res.json();
      if (data.status === 1 && data.product) {
        const p = data.product;
        const cats = String(p.categories ?? '')
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
        const name = p.product_name_fr || p.product_name || '';
        setMeta({
          name,
          brand: String(p.brands ?? '').split(',')[0].trim(),
          category: cats.length ? cats[cats.length - 1] : '',
          unit: String(p.quantity ?? '').trim(),
        });
        setOff({
          state: 'ok',
          message: name
            ? `Trouvé : ${name}${p.brands ? ` (${String(p.brands).split(',')[0]})` : ''}`
            : 'Produit trouvé, mais sans nom exploitable — complétez manuellement.',
        });
      } else {
        setOff({
          state: 'empty',
          message: 'Code introuvable sur Open Food Facts — saisissez le nom manuellement.',
        });
      }
    } catch {
      setOff({
        state: 'error',
        message: 'Open Food Facts injoignable (connexion Internet requise). Saisie manuelle possible.',
      });
    }
  }

  /** Ajout au stock : valide TOUS les champs avant tout enregistrement. */
  async function addToStock() {
    setFormError(null);
    const qty = Number(stock.quantity);
    if (!stock.quantity || Number.isNaN(qty) || qty <= 0) {
      setFormError('La quantité est obligatoire (nombre supérieur à 0).');
      return;
    }
    if (!stock.expiry_date) {
      setFormError('La date de péremption est obligatoire pour ce lot.');
      return;
    }
    if (!stock.location_id) {
      setFormError('L’emplacement est obligatoire (Frigo, Placard, Cave…).');
      return;
    }
    if (mode === 'unknown' && !meta.name.trim()) {
      setFormError('Le nom du produit est obligatoire.');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'found') {
        // Produit déjà en base → on ajoute juste un lot (aucun doublon produit)
        await apiSend('/api/lots', 'POST', {
          product_id: foundProduct.id,
          location_id: Number(stock.location_id),
          quantity: qty,
          unit: foundProduct.unit,
          expiry_date: stock.expiry_date,
        });
        setDone({
          title: `✓ ${foundProduct.name} ajouté au stock`,
          detail: `${qty} ${foundProduct.unit} · ${stock.expiry_date} · ${locations.find((l) => String(l.id) === stock.location_id)?.name ?? ''}`,
        });
      } else {
        // Anti-doublon : un produit au même nom normalisé existe déjà ?
        // → lot sur ce produit + liaison du code (jamais un 2e produit)
        const norm = (x) =>
          String(x ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        const existing = products.find((p) => norm(p.name) === norm(meta.name));
        if (existing) {
          await apiSend('/api/lots', 'POST', {
            product_id: existing.id,
            location_id: Number(stock.location_id),
            quantity: qty,
            unit: existing.unit,
            expiry_date: stock.expiry_date,
          });
          if (String(existing.barcode ?? '') !== creating.barcode) {
            await apiSend(`/api/products/${existing.id}`, 'PUT', { barcode: creating.barcode });
          }
          setDone({
            title: `✓ « ${existing.name} » déjà en stock — lot ajouté + code lié`,
            detail: `${qty} ${existing.unit} · ${stock.expiry_date} · ${locName(stock.location_id)}`,
          });
          showToast('Produit existant détecté : aucun doublon créé.');
          setStock({ ...EMPTY_STOCK });
          notifyDataChanged();
          apiGet('/api/products').then(setProducts).catch(() => {});
          return;
        }
        // Code inconnu → création du produit AVEC ses informations de stock
        await apiSend('/api/products', 'POST', {
          name: meta.name.trim(),
          brand: meta.brand.trim(),
          category: meta.category.trim(),
          unit: meta.unit.trim() || 'unité',
          barcode: creating.barcode,
          min_threshold: 1,
          initial_quantity: qty,
          expiry_date: stock.expiry_date,
          location_id: Number(stock.location_id),
        });
        setDone({
          title: `✓ « ${meta.name.trim()} » créé et ajouté au stock`,
          detail: `${qty} ${meta.unit.trim() || 'unité'} · ${stock.expiry_date} · ${locations.find((l) => String(l.id) === stock.location_id)?.name ?? ''}`,
        });
      }
      showToast('Ajout au stock confirmé.');
      setStock({ ...EMPTY_STOCK });
      notifyDataChanged();
      apiGet('/api/products').then(setProducts).catch(() => {});
    } catch (e) {
      setFormError(e.message);
    } finally {
      setSaving(false);
    }
  }

  /** Confirmation affichée → retour au scan du produit suivant. */
  function scanNext() {
    setMode(null);
    setFoundProduct(null);
    setCreating(null);
    resetForms();
    setBarcode('');
    setLastCode(null);
    if (cameraSupported) startCamera();
  }

  async function startCamera() {
    setCameraError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOn(true);
      // Attendre 2 frames : le <video> passe de display:none à visible (React)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const video = videoRef.current;
      if (!video) throw new Error('Élément vidéo absent du DOM.');
      video.srcObject = stream;
      await video.play();
      setDiag((d) => ({ ...d, playing: true, detectOk: 0, detectKo: 0, lastDetectError: '' }));

      // Formats explicites (dont QR code) quand le navigateur les expose
      let detector;
      try {
        const supported = await window.BarcodeDetector.getSupportedFormats();
        const formats = DETECTOR_FORMATS.filter((f) => supported.includes(f));
        detector = new window.BarcodeDetector(
          formats.length ? { formats } : undefined
        );
      } catch {
        detector = new window.BarcodeDetector();
      }

      let fails = 0;
      const tick = async () => {
        if (!streamRef.current) return;
        try {
          const codes = await detector.detect(video);
          setDiag((d) => ({ ...d, detectOk: d.detectOk + 1 }));
          if (codes.length > 0) {
            const value = codes[0].rawValue;
            setBarcode(value);
            lookup(value);
            return; // lookup stoppe la caméra
          }
        } catch (err) {
          fails += 1;
          setDiag((d) => ({
            ...d,
            detectKo: d.detectKo + 1,
            lastDetectError: String(err?.message ?? err).slice(0, 120),
          }));
          // Si la détection échoue en permanence → ne pas rester muet
          if (fails === 120) {
            setCameraError(
              `La détection ne démarre pas : ${err?.message ?? err}. Vérifiez que la page est ouverte dans Chrome ou Edge sur http://localhost:5173.`
            );
            stopCamera();
            return;
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch (e) {
      let msg = e.message || 'Caméra indisponible.';
      if (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError') {
        msg = 'Accès caméra refusé. Autorisez la caméra dans les réglages du navigateur, puis réessayez.';
      } else if (e.name === 'NotFoundError') {
        msg = 'Aucune caméra détectée sur cet appareil. Utilisez la saisie manuelle.';
      } else if (e.name === 'NotReadableError') {
        msg = 'Caméra déjà utilisée par une autre application. Fermez-la puis réessayez.';
      } else if (e.name === 'OverconstrainedError') {
        msg = 'Caméra non compatible avec le mode demandé. Saisissez le code manuellement.';
      }
      setCameraError(msg);
      showToast(msg);
      setCameraOn(false);
    }
  }

  /** Lier le code scanné à un produit déjà en stock (pas de doublon) — conservé. */
  async function linkBarcode() {
    if (!linkTo || !creating) return;
    try {
      const p = products.find((x) => String(x.id) === linkTo);
      await apiSend(`/api/products/${linkTo}`, 'PUT', { barcode: creating.barcode });
      showToast(`✓ Code ${creating.barcode} lié à « ${p.name} ».`);
      setMode(null);
      setCreating(null);
      resetForms();
      notifyDataChanged();
      if (cameraSupported) startCamera();
    } catch (e) {
      showToast(e.message);
    }
  }

  const locName = (id) => locations.find((l) => String(l.id) === String(id))?.name ?? '';

  return (
    <div className="page-layout is-single">
      <div className="view-content sa-page">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">CODE-BARRES & QR CODE</div>
            <h2>Scanner</h2>
            <p>
              Scannez un code-barres ou un QR code — l’application retrouve le produit
              (base StockAI d’abord, Open Food Facts en option) et vous demande les
              informations de stock avant d’enregistrer.
            </p>
          </div>
        </div>

        <section className="table-card" style={{ padding: 22 }}>
          <div className="scan-zone">
            <span className="assistant-orb" aria-hidden="true">
              <ScanLine size={18} />
            </span>
            <h3>Saisir un code-barres ou un QR code</h3>
            <p className="sa-muted">Ex. 3017620422003 — tapez puis Entrée, ou « Rechercher ».</p>
            <form
              className="chat-input"
              style={{ maxWidth: 420 }}
              onSubmit={(e) => {
                e.preventDefault();
                lookup(barcode);
              }}
            >
              <input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="3017620422003"
                aria-label="Code-barres ou QR code"
                autoComplete="off"
              />
              <button type="submit" className="primary-button">
                <Search size={15} /> Rechercher
              </button>
            </form>

            {cameraSupported ? (
              <button
                type="button"
                className="secondary-button"
                style={{ marginTop: 14 }}
                onClick={cameraOn ? stopCamera : startCamera}
              >
                <Camera size={15} /> {cameraOn ? 'Arrêter la caméra' : 'Scanner avec la caméra'}
              </button>
            ) : (
              <div className="sa-alert" style={{ background: 'var(--gold-soft)', marginTop: 12 }}>
                <span aria-hidden="true">📷</span>
                <div>
                  <b>Caméra de scan indisponible :</b>
                  <br />
                  <small>
                    {!('BarcodeDetector' in window) &&
                      '• Ce navigateur ne sait pas lire les codes-barres (BarcodeDetector absent). Utilisez Chrome ou Edge. '}
                    {!window.isSecureContext &&
                      '• Page non sécurisée (http://IP) : la caméra est bloquée. Ouvrez http://localhost:5173 sur l’ordinateur. '}
                    {window.isSecureContext && 'BarcodeDetector' in window && window === window.top &&
                      '• navigator.mediaDevices absent — redémarrez le navigateur. '}
                    {window.isSecureContext && window !== window.top &&
                      '• Page intégrée dans une iframe : le navigateur bloque la caméra. Ouvrez l’application dans un nouvel onglet. '}
                    <br />
                    La saisie manuelle ci-dessus fonctionne partout.
                  </small>
                </div>
              </div>
            )}

            {/* Diagnostic caméra (pour savoir exactement ce qui bloque) */}
            <details style={{ marginTop: 10, fontSize: 11.5 }}>
              <summary className="sa-muted" style={{ cursor: 'pointer' }}>
                🔎 Diagnostic caméra
              </summary>
              <div className="sa-muted" style={{ marginTop: 6, lineHeight: 1.7 }}>
                <div>BarcodeDetector : {'BarcodeDetector' in window ? '✓' : '✗ absent'}</div>
                <div>
                  Contexte sécurisé (HTTPS/localhost) : {window.isSecureContext ? '✓' : '✗ — caméra bloquée'}
                </div>
                <div>Dans une iframe : {window !== window.top ? '✗ oui (bloqué)' : '✓ non'}</div>
                <div>Caméra ouverte : {cameraOn ? '✓' : '✗'}</div>
                <div>
                  Frames analysées : {diag.detectOk} ok / {diag.detectKo} erreur(s)
                </div>
                {diag.lastDetectError && <div>Dernière erreur : {diag.lastDetectError}</div>}
              </div>
            </details>

            {cameraError && (
              <div className="sa-alert sa-alert--error" style={{ marginTop: 12 }}>
                <span aria-hidden="true">📷</span>
                <div>
                  <b>{cameraError}</b>
                  <br />
                  <small>La saisie manuelle ci-dessus reste disponible.</small>
                </div>
              </div>
            )}

            <video
              ref={videoRef}
              muted
              playsInline
              className="scan-video"
              style={{ display: cameraOn ? undefined : 'none' }}
            />

            {lastCode && !mode && (
              <p className="sa-muted" style={{ fontSize: 12, marginTop: 12 }}>
                Dernier code : <code>{lastCode}</code>
              </p>
            )}
          </div>
        </section>

        {/* ============ Confirmation : ajout réussi ============ */}
        {done && !mode && (
          <section className="table-card" style={{ padding: 22, marginTop: 16 }}>
            <div className="sa-alert" style={{ background: 'var(--sage-soft)' }}>
              <Check size={18} color="#4f8a69" />
              <div>
                <b>{done.title}</b>
                <br />
                <small>{done.detail}</small>
              </div>
            </div>
            <div className="form-actions" style={{ marginTop: 14 }}>
              <button type="button" className="primary-button" onClick={scanNext}>
                <Camera size={15} /> Scanner le produit suivant
              </button>
            </div>
          </section>
        )}

        {/* ============ Produit trouvé en base : infos de stock ============ */}
        {mode === 'found' && foundProduct && (
          <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setMode(null)}>
            <section role="dialog" aria-modal="true" style={{ maxWidth: 460 }}>
              <div className="modal-heading">
                <span className="create-orb" aria-hidden="true">
                  <Check size={18} />
                </span>
                <div>
                  <div className="eyebrow sage-text">PRODUIT RECONNU</div>
                  <h2>{foundProduct.name}</h2>
                  <p>
                    {foundProduct.brand ? `Marque : ${foundProduct.brand} · ` : ''}
                    {foundProduct.category ? `Catégorie : ${foundProduct.category} · ` : ''}
                    Code <code>{lastCode}</code>
                  </p>
                </div>
              </div>

              {done ? (
                <>
                  <div className="sa-alert" style={{ background: 'var(--sage-soft)' }}>
                    <Check size={18} color="#4f8a69" />
                    <div>
                      <b>{done.title}</b>
                      <br />
                      <small>{done.detail}</small>
                    </div>
                  </div>
                  <div className="form-actions" style={{ marginTop: 14 }}>
                    <button type="button" className="secondary-button" onClick={() => setMode(null)}>
                      Fermer
                    </button>
                    <button type="button" className="primary-button" onClick={scanNext}>
                      <Camera size={15} /> Scanner le produit suivant
                    </button>
                  </div>
                </>
              ) : (
                <form
                  className="profile-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addToStock();
                  }}
                >
                  <p className="sa-muted" style={{ fontSize: 12, margin: '0 0 4px' }}>
                    Complétez les informations de stock — rien n’est enregistré sans elles.
                  </p>
                  <div className="form-two">
                    <label>
                      Quantité *
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        required
                        autoFocus
                        value={stock.quantity}
                        onChange={(e) => setStock({ ...stock, quantity: e.target.value })}
                        placeholder="Ex. 1"
                      />
                      <small>Unité : {foundProduct.unit}</small>
                    </label>
                    <label>
                      Date de péremption *
                      <input
                        type="date"
                        required
                        value={stock.expiry_date}
                        onChange={(e) => setStock({ ...stock, expiry_date: e.target.value })}
                      />
                      <small>Alerte automatique dans les 7 jours.</small>
                    </label>
                  </div>
                  <label>
                    Emplacement *
                    <select
                      required
                      value={stock.location_id}
                      onChange={(e) => setStock({ ...stock, location_id: e.target.value })}
                    >
                      <option value="">— choisir —</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={String(loc.id)}>
                          {loc.icon} {loc.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {formError && <div className="sa-alert sa-alert--error">{formError}</div>}

                  <div className="form-actions">
                    <button type="button" className="secondary-button" onClick={() => setMode(null)}>
                      Annuler
                    </button>
                    <button type="submit" className="primary-button" disabled={saving}>
                      {saving ? 'Enregistrement…' : 'Ajouter au stock'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}

        {/* ============ Code inconnu : création manuelle + OFF facultatif ============ */}
        {mode === 'unknown' && creating && (
          <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setMode(null)}>
            <section role="dialog" aria-modal="true" style={{ maxWidth: 480 }}>
              <div className="modal-heading">
                <span className="create-orb" aria-hidden="true">
                  <ScanLine size={18} />
                </span>
                <div>
                  <div className="eyebrow sage-text">CODE INCONNU</div>
                  <h2>Créer le produit</h2>
                  <p>
                    Code <code>{creating.barcode}</code> — quel est ce produit ?
                  </p>
                </div>
              </div>

              {done ? (
                <>
                  <div className="sa-alert" style={{ background: 'var(--sage-soft)' }}>
                    <Check size={18} color="#4f8a69" />
                    <div>
                      <b>{done.title}</b>
                      <br />
                      <small>{done.detail}</small>
                    </div>
                  </div>
                  <div className="form-actions" style={{ marginTop: 14 }}>
                    <button type="button" className="secondary-button" onClick={() => setMode(null)}>
                      Fermer
                    </button>
                    <button type="button" className="primary-button" onClick={scanNext}>
                      <Camera size={15} /> Scanner le produit suivant
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* Open Food Facts — facultatif */}
                  <div className="form-actions" style={{ marginBottom: 10 }}>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={lookupOff}
                      disabled={off.state === 'loading'}
                    >
                      <Globe size={14} />
                      {off.state === 'loading' ? 'Recherche…' : 'Chercher sur Open Food Facts'}
                    </button>
                    <small className="sa-muted">Facultatif — nécessite Internet.</small>
                  </div>
                  {off.state !== 'idle' && (
                    <div
                      className="sa-alert"
                      style={{
                        background:
                          off.state === 'ok'
                            ? 'var(--sage-soft)'
                            : off.state === 'error' || off.state === 'empty'
                              ? 'var(--coral-soft)'
                              : 'var(--gold-soft)',
                        marginBottom: 10,
                      }}
                    >
                      <small>{off.message}</small>
                    </div>
                  )}

                  <form
                    className="profile-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addToStock();
                    }}
                  >
                    <label>
                      Nom du produit *
                      <input
                        required
                        autoFocus
                        value={meta.name}
                        onChange={(e) => setMeta({ ...meta, name: e.target.value })}
                        placeholder="Ex. Purée de tomates"
                      />
                    </label>
                    <div className="form-two">
                      <label>
                        Marque
                        <input
                          value={meta.brand}
                          onChange={(e) => setMeta({ ...meta, brand: e.target.value })}
                          placeholder="Ex. Casademont"
                        />
                      </label>
                      <label>
                        Catégorie
                        <input
                          value={meta.category}
                          onChange={(e) => setMeta({ ...meta, category: e.target.value })}
                          placeholder="Ex. Condiments"
                        />
                      </label>
                    </div>

                    <p className="sa-muted" style={{ fontSize: 12, margin: '4px 0' }}>
                      Informations de stock — obligatoires avant enregistrement :
                    </p>
                    <div className="form-two">
                      <label>
                        Quantité *
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          required
                          value={stock.quantity}
                          onChange={(e) => setStock({ ...stock, quantity: e.target.value })}
                          placeholder="Ex. 1"
                        />
                      </label>
                      <label>
                        Date de péremption *
                        <input
                          type="date"
                          required
                          value={stock.expiry_date}
                          onChange={(e) => setStock({ ...stock, expiry_date: e.target.value })}
                        />
                      </label>
                    </div>
                    <label>
                      Emplacement *
                      <select
                        required
                        value={stock.location_id}
                        onChange={(e) => setStock({ ...stock, location_id: e.target.value })}
                      >
                        <option value="">— choisir —</option>
                        {locations.map((loc) => (
                          <option key={loc.id} value={String(loc.id)}>
                            {loc.icon} {loc.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    {(() => {
                      const nrm = (x) =>
                        String(x ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
                      const dup = meta.name.trim().length >= 2 && products.find((p) => nrm(p.name) === nrm(meta.name));
                      return dup ? (
                        <div className="sa-alert" style={{ background: 'var(--gold-soft)' }}>
                          <small>
                            ⚠ « {dup.name} » existe déjà : un lot sera ajouté à ce produit et le code
                            lui sera lié — aucun doublon créé.
                          </small>
                        </div>
                      ) : null;
                    })()}

                    {formError && <div className="sa-alert sa-alert--error">{formError}</div>}

                    <div className="form-actions">
                      <button type="button" className="secondary-button" onClick={() => setMode(null)}>
                        Annuler
                      </button>
                      <button type="submit" className="primary-button" disabled={saving}>
                        {saving ? 'Enregistrement…' : 'Ajouter au stock'}
                      </button>
                    </div>
                  </form>

                  {/* Liaison à un produit existant — conservée */}
                  <div className="link-existing">
                    <b>… ou c’est un produit déjà en stock ?</b>
                    <small>Associez le code scanné pour qu’il soit reconnu la prochaine fois.</small>
                    <div className="form-actions" style={{ marginTop: 8 }}>
                      <select
                        value={linkTo}
                        onChange={(e) => setLinkTo(e.target.value)}
                        aria-label="Produit existant"
                      >
                        <option value="">— choisir un produit —</option>
                        {products
                          .filter((p) => !p.barcode)
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map((p) => (
                            <option key={p.id} value={String(p.id)}>
                              {p.name} ({p.total_quantity} {p.unit})
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={linkBarcode}
                        disabled={!linkTo}
                      >
                        Lier ce code
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
