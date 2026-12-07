// Shared helpers for the browser flows: decks live in IndexedDB now (deck-storage.js), so read them from there (or from the
// localStorage fallback when the page is in that mode), and change them the way the page does (DeckDB.commit).
exports.readDecks = page => page.evaluate(async () => {
  if (window.DeckDB) await DeckDB.ready;
  if (!window.DeckDB || DeckDB.mode !== 'idb') return JSON.parse(localStorage.getItem('xraysavvy.decks.v1') || '[]');
  return await new Promise((res, rej) => {
    const o = indexedDB.open('xraysavvy-decks', 1);
    o.onerror = () => rej(o.error);
    o.onsuccess = () => { const r = o.result.transaction(['decks'], 'readonly').objectStore('decks').getAll(); r.onsuccess = () => { o.result.close(); res(r.result); }; r.onerror = () => rej(r.error); };
  });
});
// Put decks straight into the store (as if an earlier session had saved them); the page must be reloaded afterwards.
exports.putDecks = (page, decks) => page.evaluate(async d => { await DeckDB.ready; for (const x of d) { const at = DeckDB.live().findIndex(y => y.id === x.id); if (at >= 0) DeckDB.live()[at] = x; } await DeckDB.commit(d); }, decks);
