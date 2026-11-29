/**
 * Snack Attack! runtime config.
 *
 * serverUrl: where the multiplayer server lives (the Node/Socket.IO app in
 *            server/). Leave it as '' when the page is served BY that server
 *            (npm start, Render, Railway…). Set it only when the page is
 *            hosted somewhere static (e.g. GitHub Pages) and the game server
 *            runs elsewhere.
 *
 * Example:
 *   window.SNACK_CONFIG = { serverUrl: 'https://snack-attack.onrender.com' };
 */
window.SNACK_CONFIG = {
  serverUrl: '',
};
