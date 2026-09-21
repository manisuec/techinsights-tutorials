// Minimal stand-in for pino/winston so cache.js runs unchanged.
module.exports = {
  error: (obj, msg) => console.error(`[error] ${msg}`, obj.err?.message ?? ''),
  warn: (obj, msg) => console.warn(`[warn] ${msg}`, obj.err?.message ?? ''),
};
