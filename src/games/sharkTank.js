import { requestGameJson, resizeImageFile } from '../ai.js?v=6';
import { renderSharkSvg } from '../characters.js?v=6';
import { addToWallet, bumpStat, saveSharkProduct, loadSharkProduct } from '../storage.js?v=6';
import {
  escapeHtml,
  clamp,
  formatRupees,
  ratingMeta,
  showToast,
  playChime,
  renderComposerHtml,
  bindComposer,
  renderChatHistoryHtml,
  scrollChatToBottom,
} from '../ui.js?v=6';

const MAX_PRODUCT_DESC_CHARS = 380; // Keeps photo description well under 500 tokens for rich chat history

const SHARKS = [
  { id: 'raghav', name: 'Raghav', focus: 'Profit & numbers' },
  { id: 'tara', name: 'Tara', focus: 'Design & use' },
  { id: 'arjun', name: 'Arjun', focus: 'Story & brand' },
];

const RATING_DELTA = { great: 15, good: 8, weak: 0, bad: -10 };
const MAX_ROUNDS = 5;
const OFFER_BONUS_PER_SHARK = 100;

const EXAMPLE_PRODUCT = {
  name: 'ChaiSnap Clip',
  description: 'A snap-on silicone cup collar with a tiny folding handle and built-in spice pod that keeps masala chai warm and spill-proof while commuting.',
  price: 299,
  ask: 500000,
  strengths: 'Easy to carry, low cost to mold, fun gifting appeal.',
  weakPoints: 'Needs heat-safety testing and repeat-buy reason.',
  mismatches: '',
  imageDataUrl: null,
};

export function mountSharkTank(root, { onExit, onWalletChange }) {
  let state = createInitialState();
  let composerHandle = null;
  let destroyed = false;

  function createInitialState() {
    return {
      phase: 'setup', // setup | analyzing | pitch | offers | end
      product: {
        name: '',
        description: '',
        price: 299,
        ask: 500000,
        strengths: '',
        weakPoints: '',
        mismatches: '',
        imageDataUrl: null,
      },
      savedCard: null,
      round: 0,
      sharks: SHARKS.map((s) => ({
        ...s,
        interest: 50,
        out: false,
        mood: 'neutral',
        says: '',
        lastRating: null,
      })),
      askerId: 'raghav',
      question: 'Before we start, what makes customers buy this right away?',
      history: [],
      chatLog: [],
      sending: false,
      offers: [],
      acceptedOffer: null,
      walletCredited: false,
    };
  }

  // Load previously saved card from IndexedDB
  loadSharkProduct().then((saved) => {
    if (destroyed || !saved) return;
    state.savedCard = saved;
    if (state.phase === 'setup' && !state.product.name) {
      const btn = root.querySelector('#st-load-saved');
      if (btn) btn.hidden = false;
    }
  });

  function cleanupComposer() {
    if (composerHandle) {
      composerHandle.cleanup();
      composerHandle = null;
    }
  }

  function equityForInterest(interest) {
    return clamp(Math.round(30 - (interest - 70) * (2 / 3)), 10, 30);
  }

  async function analyzePhoto(dataUrl) {
    state.product.imageDataUrl = dataUrl;
    state.phase = 'analyzing';
    render();

    const res = await requestGameJson({
      system:
        'You analyze a product photo for Shark Tank. Write a crisp, concrete description (2 concise sentences under 70 words: shape, material, colors, likely use), plus short strengths, weak points, and any mismatch with the user name. ' +
        'Reply JSON: {"name":"suggested name if blank","description":"2 concise sentences","strengths":"<=10 words","weak_points":"<=10 words","mismatches":"short note or none"}',
      contextSummary: `User product name: "${state.product.name || 'unnamed'}". Price: ₹${state.product.price || 0}.`,
      userText: 'Summarize this product photo concisely for the sharks.',
      imageDataUrl: dataUrl,
      maxOutputTokens: 280,
      temperature: 0.45,
      validate: (obj) => {
        const desc = String(obj.description || '').trim();
        if (!desc) return null;
        return {
          name: String(obj.name || '').trim().slice(0, 60),
          description: desc.slice(0, MAX_PRODUCT_DESC_CHARS),
          strengths: String(obj.strengths || '').trim().slice(0, 90),
          weakPoints: String(obj.weak_points || '').trim().slice(0, 90),
          mismatches: String(obj.mismatches || '').trim().slice(0, 90),
        };
      },
    });

    if (destroyed) return;

    if (!res.ok) {
      showToast(res.message, 'warn');
      state.phase = 'setup';
      render();
      return;
    }

    if (!state.product.name && res.data.name) state.product.name = res.data.name;
    state.product.description = res.data.description;
    state.product.strengths = res.data.strengths;
    state.product.weakPoints = res.data.weakPoints;
    state.product.mismatches = /^none$/i.test(res.data.mismatches) ? '' : res.data.mismatches;
    state.phase = 'setup';
    playChime('good');
    showToast('Product details updated!', 'info');
    render();
  }

  async function startPitch() {
    await saveSharkProduct(state.product);
    state.savedCard = state.product;
    state.round = 0;
    state.history = [];
    state.offers = [];
    state.acceptedOffer = null;
    state.walletCredited = false;
    state.sharks = SHARKS.map((s) => ({
      ...s,
      interest: 50,
      out: false,
      mood: 'neutral',
      says: '',
      lastRating: null,
    }));
    state.askerId = 'raghav';
    state.question = `You’re asking ${formatRupees(state.product.ask)} at ${formatRupees(state.product.price)}/unit. What’s your cost to make one?`;
    state.sharks[0].says = state.question;
    state.sharks[1].says = 'Walk us through how people actually use it.';
    state.sharks[2].says = 'Sell me the story—why will people talk about this?';
    state.chatLog = [{ role: 'ai', speaker: 'Raghav', text: state.question }];
    state.history = [{ role: 'assistant', content: `Raghav asked: ${state.question}` }];
    state.phase = 'pitch';
    playChime('tap');
    render();
  }

  async function submitAnswer(message) {
    if (state.sending || state.phase !== 'pitch') return;
    state.sending = true;
    const answer = message.trim();
    const activeIds = state.sharks.filter((s) => !s.out).map((s) => s.id);
    const askerBefore = state.sharks.find((s) => s.id === state.askerId)?.name || 'Shark';
    state.chatLog.push({ role: 'user', speaker: 'You', tag: `To ${askerBefore}`, text: answer });
    render();

    const p = state.product;
    const system =
      'You are 3 Shark Tank investors: raghav (blunt, profit/cost), tara (precise, design/use), arjun (dramatic, story/brand). ' +
      'Remember the founder’s earlier answers from chat history and flag contradictions. ' +
      'Rate the founder answer for EACH shark (great, good, weak, bad) with a crisp reaction (<=10 words each), and pick next_question from one active shark (<=14 words). ' +
      'Reply JSON: {"raghav":{"rating":"great|good|weak|bad","says":"..."},"tara":{"rating":"...","says":"..."},"arjun":{"rating":"...","says":"..."},"next_question":{"from":"raghav|tara|arjun","text":"..."}}';

    const ctx = `Product:${p.name}. ${p.description.slice(0, MAX_PRODUCT_DESC_CHARS)}. Price:₹${p.price}. Ask:₹${p.ask}. Weak:${p.weakPoints.slice(0, 70)}. Active:[${activeIds.join(',')}]. Round:${state.round + 1}/${MAX_ROUNDS}.`;

    const validRate = (r) => ['great', 'good', 'weak', 'bad'].includes(r);
    const res = await requestGameJson({
      system,
      contextSummary: ctx,
      history: state.history.slice(-10),
      userText: `Q(${state.askerId}): ${state.question}\nA: ${answer}`,
      maxOutputTokens: 320,
      temperature: 0.7,
      validate: (obj) => {
        for (const id of activeIds) {
          if (!obj[id] || !validRate(obj[id].rating)) return null;
        }
        const nq = obj.next_question;
        if (!nq || !nq.text) return null;
        return {
          raghav: obj.raghav,
          tara: obj.tara,
          arjun: obj.arjun,
          next_question: {
            from: activeIds.includes(nq.from) ? nq.from : activeIds[0],
            text: String(nq.text).trim().slice(0, 140),
          },
        };
      },
    });

    if (destroyed) return;
    state.sending = false;

    if (!res.ok) {
      state.chatLog.pop();
      if (res.code === 'INVALID_JSON') {
        showToast('Say that again? No penalty applied.', 'warn');
      } else {
        showToast(res.message, 'warn');
      }
      render();
      return;
    }

    let anyGood = false;
    state.sharks.forEach((s) => {
      if (s.out) return;
      const item = res.data[s.id];
      if (!item) return;
      const rating = validRate(item.rating) ? item.rating : 'weak';
      const delta = RATING_DELTA[rating] ?? 0;
      if (delta > 0) anyGood = true;
      s.interest = clamp(s.interest + delta, 0, 100);
      s.lastRating = rating;
      s.says = String(item.says || '').trim().slice(0, 110);
      s.mood = rating;
      if (s.interest <= 20) {
        s.out = true;
        s.mood = 'out';
        if (!s.says) s.says = 'I’m out.';
      }
      state.chatLog.push({
        role: 'ai',
        speaker: s.name,
        rating,
        tag: s.out ? 'OUT' : '',
        text: s.says,
      });
    });

    const summaryReactions = state.sharks
      .filter((s) => activeIds.includes(s.id))
      .map((s) => `${s.name}(${s.lastRating}): ${s.says}`)
      .join(' | ');
    state.history.push({ role: 'user', content: answer });
    state.history.push({ role: 'assistant', content: `${summaryReactions} Next(${res.data.next_question.from}): ${res.data.next_question.text}` });
    playChime(anyGood ? 'good' : 'bad');

    const remaining = state.sharks.filter((s) => !s.out);
    if (remaining.length === 0) {
      state.phase = 'end';
      state.offers = [];
      render();
      return;
    }

    if (state.round >= MAX_ROUNDS - 1) {
      state.offers = remaining
        .filter((s) => s.interest >= 70)
        .map((s) => ({
          sharkId: s.id,
          name: s.name,
          interest: s.interest,
          equity: equityForInterest(s.interest),
          amount: state.product.ask,
        }))
        .sort((a, b) => a.equity - b.equity);

      if (state.offers.length > 0 && !state.walletCredited) {
        const reward = state.offers.length * OFFER_BONUS_PER_SHARK;
        addToWallet(reward);
        state.walletCredited = true;
        onWalletChange?.();
        playChime('win');
      }
      state.phase = state.offers.length > 0 ? 'offers' : 'end';
      render();
      return;
    }

    state.round += 1;
    const validAsker = remaining.some((s) => s.id === res.data.next_question.from)
      ? res.data.next_question.from
      : remaining[0].id;
    state.askerId = validAsker;
    state.question = res.data.next_question.text;
    const nextAskerName = remaining.find((s) => s.id === validAsker)?.name || 'Shark';
    state.chatLog.push({ role: 'ai', speaker: nextAskerName, tag: 'Question', text: state.question });
    render();
  }

  function render() {
    cleanupComposer();
    const { phase, product } = state;

    if (phase === 'setup') {
      root.innerHTML = `
      <div class="game-layout theme-shark">
        <div class="game-stage">
          <div class="setup-card">
            <div class="setup-head">
              <div>
                <span class="pill-soft">Step 1 · Product Card</span>
                <h2>Prepare your pitch</h2>
              </div>
              <div class="setup-quick-btns">
                <button type="button" class="mini-action" id="st-load-saved" ${state.savedCard ? '' : 'hidden'}>Load Saved</button>
                <button type="button" class="mini-action" id="st-fill-demo">Example</button>
              </div>
            </div>

            <div class="photo-box">
              ${product.imageDataUrl
                ? `<img src="${product.imageDataUrl}" alt="Product preview" class="setup-preview" />
                   <div class="photo-actions">
                     <label class="btn btn-outline btn-sm">
                       <input type="file" id="st-photo" accept="image/*" hidden />
                       Replace Photo
                     </label>
                     <button type="button" class="btn btn-outline btn-sm" id="st-remove-photo">Remove</button>
                   </div>`
                : `<label class="photo-drop" for="st-photo">
                     <input type="file" id="st-photo" accept="image/*" hidden />
                     <strong>+ Add Product Photo</strong> <span class="muted">(Optional)</span>
                   </label>`}
            </div>

            ${product.strengths || product.weakPoints || product.mismatches
              ? `<div class="ai-notes-box">
                   ${product.strengths ? `<div><strong>Strengths:</strong> ${escapeHtml(product.strengths)}</div>` : ''}
                   ${product.weakPoints ? `<div><strong>Watch out:</strong> ${escapeHtml(product.weakPoints)}</div>` : ''}
                   ${product.mismatches ? `<div><strong>Note:</strong> ${escapeHtml(product.mismatches)}</div>` : ''}
                 </div>`
              : ''}

            <div class="form-grid">
              <div>
                <label class="field-label" for="st-name">Product Name</label>
                <input id="st-name" class="field-input" maxlength="60" placeholder="e.g. Solar Cap" value="${escapeHtml(product.name)}" />
              </div>
              <div class="form-split">
                <div>
                  <label class="field-label" for="st-price">Unit Price (₹)</label>
                  <input id="st-price" class="field-input" type="number" min="1" placeholder="299" value="${product.price || ''}" />
                </div>
                <div>
                  <label class="field-label" for="st-ask">Raise Amount (₹)</label>
                  <input id="st-ask" class="field-input" type="number" min="1000" step="1000" placeholder="500000" value="${product.ask || ''}" />
                </div>
              </div>
              <div>
                <label class="field-label" for="st-desc">Description</label>
                <textarea id="st-desc" class="field-textarea" rows="3" maxlength="${MAX_PRODUCT_DESC_CHARS}" placeholder="What does it do, who buys it, why is it great?">${escapeHtml(product.description)}</textarea>
              </div>
            </div>

            <button type="button" class="btn btn-primary btn-block" id="st-enter">Enter the Tank →</button>
          </div>
        </div>
      </div>`;

      const syncFields = () => {
        product.name = root.querySelector('#st-name')?.value.trim() || '';
        product.price = Math.max(0, Number(root.querySelector('#st-price')?.value) || 0);
        product.ask = Math.max(0, Number(root.querySelector('#st-ask')?.value) || 0);
        product.description = (root.querySelector('#st-desc')?.value.trim() || '').slice(0, MAX_PRODUCT_DESC_CHARS);
      };

      root.querySelector('#st-photo')?.addEventListener('change', async (e) => {
        syncFields();
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await resizeImageFile(file, 512, 0.68);
          playChime('tap');
          analyzePhoto(dataUrl);
        } catch (err) {
          showToast(err.message || 'Could not load image.', 'warn');
        }
      });

      root.querySelector('#st-remove-photo')?.addEventListener('click', () => {
        syncFields();
        product.imageDataUrl = null;
        product.strengths = '';
        product.weakPoints = '';
        product.mismatches = '';
        render();
      });

      root.querySelector('#st-fill-demo')?.addEventListener('click', () => {
        state.product = { ...EXAMPLE_PRODUCT };
        playChime('tap');
        render();
      });

      root.querySelector('#st-load-saved')?.addEventListener('click', () => {
        if (!state.savedCard) return;
        state.product = {
          name: state.savedCard.name || '',
          description: state.savedCard.description || '',
          price: state.savedCard.price || 299,
          ask: state.savedCard.ask || 500000,
          strengths: state.savedCard.strengths || '',
          weakPoints: state.savedCard.weakPoints || '',
          mismatches: state.savedCard.mismatches || '',
          imageDataUrl: state.savedCard.imageDataUrl || null,
        };
        playChime('tap');
        render();
      });

      root.querySelector('#st-enter')?.addEventListener('click', () => {
        syncFields();
        if (!product.name || !product.description) {
          showToast('Add a product name and description (or tap Example).', 'warn');
          return;
        }
        if (product.price <= 0 || product.ask <= 0) {
          showToast('Enter valid price and raise amounts.', 'warn');
          return;
        }
        startPitch();
      });
      return;
    }

    if (phase === 'analyzing') {
      root.innerHTML = `
      <div class="game-layout theme-shark">
        <div class="game-stage center-stage">
          <div class="loading-card">
            <div class="spinner"></div>
            <h3>Sharks are taking a look…</h3>
            <p class="muted">Hang tight for just a moment.</p>
          </div>
        </div>
      </div>`;
      return;
    }

    if (phase === 'pitch') {
      const asker = state.sharks.find((s) => s.id === state.askerId) || state.sharks[0];
      root.innerHTML = `
      <div class="game-layout theme-shark">
        <div class="game-stage">
          <div class="meta-strip top-strip">
            <span class="mini-pill">Round ${state.round + 1}/${MAX_ROUNDS}</span>
            <span class="mini-pill mini-pill-accent">${escapeHtml(product.name)} · ${formatRupees(product.price)}</span>
          </div>

          <div class="sharks-row">
            ${state.sharks
              .map((s) => {
                const rm = ratingMeta(s.lastRating);
                const isAsker = s.id === state.askerId && !s.out;
                const barCls = s.interest >= 70 ? 'is-high' : s.interest >= 40 ? 'is-mid' : 'is-low';
                return `
                <div class="shark-card ${s.out ? 'is-out' : ''} ${isAsker ? 'is-asking' : ''}">
                  <div class="shark-avatar">${renderSharkSvg(s.id, { mood: s.mood })}</div>
                  <div class="shark-name">${s.name}</div>
                  <div class="shark-focus">${s.out ? 'OUT' : `${s.interest}%`}</div>
                  <div class="meter-track meter-thin">
                    <div class="meter-fill ${barCls}" style="width:${s.interest}%"></div>
                  </div>
                  ${s.out
                    ? `<span class="rating-badge badge-bad badge-xs">OUT</span>`
                    : rm.label
                    ? `<span class="rating-badge ${rm.cls} badge-xs">${rm.label}</span>`
                    : `<span class="tiny-tag">${s.focus}</span>`}
                  ${s.says ? `<div class="shark-note">“${escapeHtml(s.says.slice(0, 56))}”</div>` : ''}
                </div>`;
              })
              .join('')}
          </div>

          <div class="speech-bubble bubble-pop tank-question">
            <div class="bubble-head">
              <span class="speaker-name">${asker.name} asks</span>
              <span class="mini-pill">Need 70% for offer</span>
            </div>
            <p>${state.sending ? 'Sharks are debating your answer…' : `“${escapeHtml(state.question)}”`}</p>
          </div>

          ${renderChatHistoryHtml(state.chatLog, { id: 'st-log' })}
        </div>

        ${renderComposerHtml({
          idPrefix: 'st',
          placeholder: `Answer ${asker.name}…`,
          disabled: state.sending,
        })}
      </div>`;

      scrollChatToBottom(root, 'st-log');

      composerHandle = bindComposer(root, {
        idPrefix: 'st',
        onSubmit: submitAnswer,
      });
      return;
    }

    if (phase === 'offers') {
      const reward = state.offers.length * OFFER_BONUS_PER_SHARK;
      root.innerHTML = `
      <div class="game-layout theme-shark">
        <div class="game-stage">
          <div class="offers-card">
            <span class="rating-badge badge-great">${state.offers.length} Offer${state.offers.length > 1 ? 's' : ''}! +${formatRupees(reward)}</span>
            <h2>Pick your shark</h2>
            <p class="muted">You earned ${formatRupees(reward)} wallet bonus (${formatRupees(OFFER_BONUS_PER_SHARK)} per offer). Accept one deal to close!</p>
            <div class="offers-list">
              ${state.offers
                .map(
                  (o) => `
                <div class="offer-item">
                  <div class="char-frame char-sm">${renderSharkSvg(o.sharkId, { mood: 'excited' })}</div>
                  <div class="offer-info">
                    <strong>${escapeHtml(o.name)}</strong>
                    <div>${formatRupees(o.amount)} for <strong>${o.equity}%</strong> equity</div>
                    <div class="muted">Interest: ${o.interest}%</div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" data-accept="${o.sharkId}">Accept</button>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>`;

      root.querySelectorAll('[data-accept]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-accept');
          state.acceptedOffer = state.offers.find((o) => o.sharkId === id) || null;
          bumpStat('sharkDeals');
          playChime('win');
          state.phase = 'end';
          render();
        });
      });
      return;
    }

    // End phase
    const deal = state.acceptedOffer;
    root.innerHTML = `
    <div class="game-layout theme-shark">
      <div class="game-stage center-stage">
        <div class="result-card ${deal ? 'is-win' : 'is-loss'}">
          ${deal
            ? `<div class="char-frame char-lg">${renderSharkSvg(deal.sharkId, { mood: 'excited' })}</div>
               <span class="rating-badge badge-great">DEAL CLOSED</span>
               <h2>${escapeHtml(deal.name)} invested ${formatRupees(deal.amount)}!</h2>
               <p class="result-quote">Equity: <strong>${deal.equity}%</strong> · Wallet bonus: <strong>+${formatRupees(state.offers.length * OFFER_BONUS_PER_SHARK)}</strong></p>`
            : `<span class="rating-badge badge-bad">NO DEAL</span>
               <h2>${state.sharks.every((s) => s.out) ? 'All sharks went out' : 'No shark reached 70%'}</h2>
               <p class="result-quote">Sharpen your numbers, story, or design and pitch again!</p>`}
          <div class="result-stats">
            ${state.sharks
              .map((s) => `<div><span>${s.name}</span><strong>${s.out ? 'OUT' : `${s.interest}%`}</strong></div>`)
              .join('')}
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-outline" id="st-hub">Main Menu</button>
            <button type="button" class="btn btn-primary" id="st-again">Pitch Again</button>
          </div>
        </div>
      </div>
    </div>`;

    root.querySelector('#st-hub')?.addEventListener('click', () => onExit?.());
    root.querySelector('#st-again')?.addEventListener('click', () => {
      state.phase = 'setup';
      render();
    });
  }

  render();

  return {
    title: 'Shark Tank',
    destroy: () => {
      destroyed = true;
      cleanupComposer();
    },
  };
}
