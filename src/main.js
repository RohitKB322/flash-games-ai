import { getWallet, getStats } from './storage.js?v=7';
import { renderCardIcon } from './characters.js?v=7';
import { escapeHtml, formatRupees, playChime } from './ui.js?v=7';
import { mountSketchSell } from './games/sketchSell.js?v=7';
import { mountCourtroom } from './games/courtroom.js?v=7';
import { mountSharkTank } from './games/sharkTank.js?v=7';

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
      </div>
    </header>
    <main id="view-root" class="view-root"></main>
  `;

  appEl.querySelector('#btn-back')?.addEventListener('click', () => {
    playChime('tap');
    showHub();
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

      <p class="hub-footer">Progress saves automatically in your browser.</p>
    </section>
  `;

  root.querySelectorAll('[data-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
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

// Boot directly into the game hub — no API key prompt needed!
showHub();
