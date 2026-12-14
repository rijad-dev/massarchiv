// Antworten der Routen an einer Stelle. Ein Fehler mit status zwischen 400 und
// 599 geht mit diesem Status an den Client, jeder andere als 500.

// Für Routen, die selbst antworten: unerwartete Fehler als 500 mit Text.
export const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((error) => {
  console.error(error);
  res.status(500).json({ error: error.message });
});

// Für Routen, die ihr Ergebnis zurückgeben: Ergebnis als JSON, Fehler mit
// Status, Text und gegebenenfalls details. quiet schreibt nichts ins Log.
export const send = (fn, { quiet = false } = {}) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500 && !quiet) console.error(error);
    if (!res.headersSent) res.status(status).json({ error: error.message, ...(error.details ?? {}) });
  }
};

export const httpError = (status, message) => Object.assign(new Error(message), { status });
export const badRequest = (message) => httpError(400, message);
