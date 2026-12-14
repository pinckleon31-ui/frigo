import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ScanLine, Camera, Search } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

/**
 * Scanner — saisie code-barres + scan caméra réel
 * (BarcodeDetector, disponible dans Chrome/Edge ; sinon saisie manuelle).
 */
export default function Scanner() {
  const [barcode, setBarcode] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraSupported] = useState(() => 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia);
  const [creating, setCreating] = useState(null); // {name, barcode}
  const [name, setName] = useState('');
  const [lastCode, setLastCode] = useState(null);
  const [linkTo, setLinkTo] = useState('');
  const [products, setProducts] = useState([]);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nav = useNavigate();

  useEffect(() => {
    return () => stopCamera();
  }, []);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }

  async function lookup(code) {
    const clean = String(code).trim();
    if (!clean) return;
    setLastCode(clean);
    try {
      const list = await apiGet('/api/products');
      setProducts(list);
      const found = list.find((p) => String(p.barcode ?? '') === clean);
      if (found) {
        showToast(`✓ ${found.name} — code ${clean} reconnu.`);
        setCreating(null);
        nav('/stocks');
      } else {
        setCreating({ barcode: clean });
        setName('');
        setLinkTo('');
      }
    } catch (e) {
      showToast(e.message);
    }
  }

  /** Lier le code scanné à un produit déjà en stock (pas de doublon). */
  async function linkBarcode() {
    if (!linkTo) return;
    try {
      const p = products.find((x) => String(x.id) === linkTo);
      await apiSend(`/api/products/${linkTo}`, 'PUT', { barcode: creating.barcode });
      showToast(`✓ Code ${creating.barcode} lié à « ${p.name} ».`);
      setCreating(null);
      notifyDataChanged();
      nav('/stocks');
    } catch (e) {
      showToast(e.message);
    }
  }

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOn(true);
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();

      const detector = new window.BarcodeDetector();
      const tick = async () => {
        if (!streamRef.current) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length > 0) {
            const value = codes[0].rawValue;
            setBarcode(value);
            stopCamera();
            lookup(value);
            return;
          }
        } catch {
          /* image pas prête */
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch (e) {
      showToast(`Caméra indisponible : ${e.message}`);
      setCameraOn(false);
    }
  }

  async function createProduct() {
    try {
      await apiSend('/api/products', 'POST', {
        name: name.trim(),
        barcode: creating.barcode,
        min_threshold: 1,
      });
      showToast(`Produit « ${name.trim()} » créé avec le code ${creating.barcode}.`);
      setCreating(null);
      notifyDataChanged();
      nav('/stocks');
    } catch (e) {
      showToast(e.message);
    }
  }

  return (
    <div className="page-layout is-single">
      <div className="view-content sa-page">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">CODE-BARRES</div>
            <h2>Scanner</h2>
            <p>Scannez un code-barres pour retrouver un produit — ou l’enregistrer s’il est inconnu.</p>
          </div>
        </div>

        <section className="table-card" style={{ padding: 22 }}>
          <div className="scan-zone">
            <span className="assistant-orb" aria-hidden="true">
              <ScanLine size={18} />
            </span>
            <h3>Saisir un code-barres</h3>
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
                aria-label="Code-barres"
                inputMode="numeric"
              />
              <button type="submit" className="primary-button">
                <Search size={15} /> Rechercher
              </button>
            </form>

            {cameraSupported ? (
              <button type="button" className="secondary-button" style={{ marginTop: 14 }} onClick={cameraOn ? stopCamera : startCamera}>
                <Camera size={15} /> {cameraOn ? 'Arrêter la caméra' : 'Scanner avec la caméra'}
              </button>
            ) : (
              <p className="sa-muted" style={{ fontSize: 11, marginTop: 12 }}>
                La caméra nécessite Chrome ou Edge (BarcodeDetector). La saisie manuelle fonctionne partout.
              </p>
            )}

            {cameraOn && (
              <video ref={videoRef} muted playsInline className="scan-video" />
            )}
          </div>
        </section>

        {creating && (
          <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setCreating(null)}>
            <section role="dialog" aria-modal="true" style={{ maxWidth: 440 }}>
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
              <form
                className="profile-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  createProduct();
                }}
              >
                <label>
                  Nom du produit *
                  <input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Purée de tomates" />
                </label>
                <div className="form-actions">
                  <button type="button" className="secondary-button" onClick={() => setCreating(null)}>
                    Annuler
                  </button>
                  <button type="submit" className="primary-button" disabled={!name.trim()}>
                    Créer et ouvrir les Stocks
                  </button>
                </div>
              </form>

              <div className="link-existing">
                <b>… ou c’est un produit déjà en stock ?</b>
                <small>Associez le code scanné pour qu’il soit reconnu la prochaine fois.</small>
                <div className="form-actions" style={{ marginTop: 8 }}>
                  <select value={linkTo} onChange={(e) => setLinkTo(e.target.value)} aria-label="Produit existant">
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
                  <button type="button" className="secondary-button" onClick={linkBarcode} disabled={!linkTo}>
                    Lier ce code
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
