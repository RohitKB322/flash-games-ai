import { getApiKey, setApiKey, clearApiKey, getWallet, getStats } from './storage.js';
import { verifyApiKey } from './ai.js';
import { renderCardIcon } from './characters.js';
import { escapeHtml, formatRupees, showToast, playChime } from './ui.js';
import { mountSketchSell } from './games/sketchSell.js';
import { mountCourtroom } from './games/courtroom.js';
import { mountSharkTank } from './games/sharkTank.js';

const GAMES = [
  {
    id: 'sketch',
    name: 'Sketch and Sell',
    theme: 'theme-sketch',
    tag: 'Draw · Photo · Pitch',
    desc: 'Draw or upload a gadget to solve a problem and sell it.',
    statKey: 'sketchWins',
    statLabel: 'sold',
    mount: mountSketchSell,
  },
  {
    id: 'courtroom',
    name: 'Courtroom',
    theme: 'theme-court',
    tag: 'Argue · Evidence',
    desc: 'Defend your client in 5 sharp rounds to win the judge.',
    statKey: 'courtWins',
    statLabel: 'won',
    mount: mountCourtroom,
  },
  {
    id: 'shark',
    name: 'Shark Tank',
    theme: 'theme-shark',
    tag: 'Photo · Pitch · Equity',
    desc: 'Pitch your product to 3 sharks and close a deal.',
    statKey: 'sharkDeals',
    statLabel: 'deals',
    mount: mountSharkTank,
  },
];

const appEl = document.getElementById('app');
let activeGame = null;
let currentGameMeta = null;

function renderShell() {
  appEl.innerHTML = `
    <header class="topbar">
      <div class="topbar-left">
        <button type="button" class="icon-btn" id="btn-back" aria-label="Back to menu" ${currentGameMeta ? '' : 'hidden'}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <span class="topbar-title" id="topbar-title">${currentGameMeta ? escapeHtml(currentGameMeta.name) : 'AI Mini Games'}</span>
      </div>
      <div class="topbar-right">
        <div class="wallet-pill" id="wallet-badge" aria-label="Wallet balance">
          <span>${formatRupees(getWallet())}</span>
        </div>
        <button type="button" class="icon-btn" id="btn-key" aria-label="Access key settings" title="Access key">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
        </button>
      </div>
    </header>
    <main id="view-root" class="view-root"></main>
  `;

  appEl.querySelector('#btn-back')?.addEventListener('click', () => {
    playChime('tap');
    showHub();
  });

  appEl.querySelector('#btn-key')?.addEventListener('click', () => {
    playChime('tap');
    openKeyGate({ allowClose: Boolean(getApiKey()) });
  });
}

function updateWalletBadge() {
  const el = appEl.querySelector('#wallet-badge span');
  if (el) el.textContent = formatRupees(getWallet());
}

function destroyActiveGame() {
  if (activeGame?.destroy) {
    activeGame.destroy();
  }
  activeGame = null;
  currentGameMeta = null;
}

function showHub() {
  destroyActiveGame();
  renderShell();
  const root = appEl.querySelector('#view-root');
  const stats = getStats();

  root.innerHTML = `
    <section class="hub-scroll">
      <div class="hub-hero">
        <h1>Pick a mini game</h1>
        <p>Quick AI-powered rounds. Your wallet carries across every game.</p>
      </div>

      <div class="hub-grid">
        ${GAMES.map((g) => {
          const count = stats[g.statKey] || 0;
          return `
          <button type="button" class="game-card ${g.theme}" data-game="${g.id}">
            ${renderCardIcon(g.id)}
            <div class="game-card-body">
              <h2>${escapeHtml(g.name)}</h2>
              <p>${escapeHtml(g.desc)}</p>
              <div class="card-meta">
                <span class="card-tag">${escapeHtml(g.tag)}</span>
                ${count > 0 ? `<span class="card-wins">${count} ${g.statLabel}</span>` : ''}
              </div>
            </div>
            <span class="card-arrow" aria-hidden="true">→</span>
          </button>`;
        }).join('')}
      </div>

      <p class="hub-footer">Sketches &amp; optional photos are analyzed once per round for speed and low cost.</p>
    </section>
  `;

  root.querySelectorAll('[data-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!getApiKey()) {
        openKeyGate({ allowClose: false });
        return;
      }
      const id = btn.getAttribute('data-game');
      const meta = GAMES.find((g) => g.id === id);
      if (meta) {
        playChime('tap');
        launchGame(meta);
      }
    });
  });
}

function launchGame(meta) {
  destroyActiveGame();
  currentGameMeta = meta;
  renderShell();
  const root = appEl.querySelector('#view-root');
  activeGame = meta.mount(root, {
    onExit: () => showHub(),
    onWalletChange: () => updateWalletBadge(),
  });
}

function openKeyGate({ allowClose = false } = {}) {
  const existing = document.getElementById('key-gate');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'key-gate';
  overlay.className = 'gate-backdrop';
  overlay.innerHTML = `
    <div class="gate-card" role="dialog" aria-modal="true" aria-labelledby="gate-title">
      <div class="gate-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
      </div>
      <h1 id="gate-title">AI Mini Games</h1>
      <p>Enter your API key to unlock and play.</p>

      <form class="gate-form" id="gate-form" autocomplete="off">
        <div class="key-input-wrap">
          <input
            type="password"
            id="gate-key-input"
            placeholder="Paste API key…"
            value="${escapeHtml(getApiKey())}"
            required
          />
          <button type="button" class="key-toggle" id="gate-toggle">Show</button>
        </div>
        <div class="gate-error" id="gate-error" hidden></div>
        <button type="submit" class="btn btn-primary btn-block" id="gate-submit">Start Playing</button>
        <button type="button" class="btn btn-outline btn-block" id="gate-force" hidden>Continue Anyway</button>
        ${allowClose
          ? `<div class="btn-row">
               <button type="button" class="btn btn-outline btn-sm" id="gate-clear">Clear Key</button>
               <button type="button" class="btn btn-outline btn-sm" id="gate-cancel">Cancel</button>
             </div>`
          : ''}
      </form>
      <p class="gate-note">Stored only in this browser. Uploaded photos &amp; sketches are sent once for analysis.</p>
    </div>
  `;

  document.body.appendChild(overlay);

  const input = overlay.querySelector('#gate-key-input');
  const toggle = overlay.querySelector('#gate-toggle');
  const errEl = overlay.querySelector('#gate-error');
  const submitBtn = overlay.querySelector('#gate-submit');
  const forceBtn = overlay.querySelector('#gate-force');
  const form = overlay.querySelector('#gate-form');

  setTimeout(() => input?.focus(), 60);

  toggle?.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    toggle.textContent = show ? 'Hide' : 'Show';
  });

  overlay.querySelector('#gate-cancel')?.addEventListener('click', () => overlay.remove());
  overlay.querySelector('#gate-clear')?.addEventListener('click', () => {
    clearApiKey();
    input.value = '';
    showToast('Key removed.');
    overlay.remove();
    openKeyGate({ allowClose: false });
  });

  forceBtn?.addEventListener('click', () => {
    const val = input.value.trim();
    if (!val) return;
    setApiKey(val);
    overlay.remove();
    showHub();
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = input.value.trim();
    errEl.hidden = true;
    forceBtn.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Checking…';

    const result = await verifyApiKey(val);
    submitBtn.disabled = false;
    submitBtn.textContent = 'Start Playing';

    if (result.ok) {
      setApiKey(val);
      playChime('good');
      overlay.remove();
      showHub();
      return;
    }

    errEl.textContent = result.message || 'Could not verify key.';
    errEl.hidden = false;
    if (result.reason === 'network') {
      forceBtn.hidden = false;
    }
  });
}

// Boot
showHub();
if (!getApiKey()) {
  openKeyGate({ allowClose: false });
}
