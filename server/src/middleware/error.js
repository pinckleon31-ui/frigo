/**
 * Gestion centralisée des erreurs.
 */
export function notFound(req, res) {
  res.status(404).json({ error: 'Route introuvable', path: req.originalUrl });
}

// Express reconnaît ce gestionnaire à 4 paramètres.
export function errorHandler(err, req, res, _next) { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error('[server] erreur :', err);
  }
  res.status(status).json({
    error: status >= 500 ? 'Erreur interne du serveur' : err.message,
    ...(err.details ? { details: err.details } : {}),
  });
}

/** Enveloppe les routes async pour propager les erreurs à errorHandler. */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

/** Erreur HTTP simple. */
export function httpError(status, message, details) {
  const err = new Error(message);
  err.status = status;
  if (details) err.details = details;
  return err;
}
