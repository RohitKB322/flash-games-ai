import { requestGameJson, resizeImageFile, canvasToCompactJpeg, isCanvasBlank } from '../ai.js?v=8';
import { renderCustomerSvg } from '../characters.js?v=8';
import { addToWallet, bumpStat } from '../storage.js?v=8';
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
} from '../ui.js?v=8';

const PROBLEM_DOMAINS = [
  'daily commute', 'kitchen cooking', 'college hostel', 'pet care',
  'monsoon weather', 'home office', 'gym & fitness', 'road trip',
  'laundry & closet', 'bedroom sleep', 'street food', 'garden balcony',
];

const SKETCH_START_INTEREST = { clear: 60, partial: 45, unclear: 30 };
const RATING_DELTA = { great: 15, good: 8, weak: 0, bad: -10 };
const MAX_SELL_TURNS = 3;
const DRAW_SECONDS = 30;
const MAX_ITEM_DESC_CHARS = 360; // Strictly well under 500 tokens to leave plenty of chat history budget

export function mountSketchSell(root, { onExit, onWalletChange }) {
  let recentTopics = [];
  let state = createEmptyState();
  let timerId = null;
  let composerHandle = null;
  let destroyed = false;

  function createEmptyState() {
    return {
      phase: 'loading_problem', // loading_problem | problem_error | create | analyzing | describe | sell | end
      customer: { name: 'Customer', variant: 0, title: '', problem: '' },
      timeLeft: DRAW_SECONDS,
      tool: 'pen',
      color: '#1E2430',
      imageDataUrl: null,
      source: 'sketch',
      sketchQuality: 'partial',
      guess: '',
      description: '',
      interest: 45,
      customerMood: 'neutral',
      customerLine: '',
      lastRating: null,
      turnsUsed: 0,
      history: [],
      chatLog: [],
      sending: false,
      earned: 0,
      errorMessage: '',
    };
  }

  async function generateProblem() {
    clearTimer();
    state = createEmptyState();
    render();

    const domain = PROBLEM_DOMAINS[Math.floor(Math.random() * PROBLEM_DOMAINS.length)];
    const avoid = recentTopics.slice(-8).join(', ');
    const variant = Math.floor(Math.random() * 4);
    const seedNames = [
      'Aarav', 'Ishaan', 'Karthik', 'Pranav', 'Harish', 'Deepak', 'Suresh', 'Manoj',
      'Ramesh', 'Ganesh', 'Ashwin', 'Vivek', 'Tanvi', 'Anjali', 'Kavita', 'Pooja',
      'Shreya', 'Deepika', 'Ritu', 'Sunita', 'Pallavi', 'Swati', 'Aditi', 'Bhavna',
      'Shruti', 'Nandini', 'Kunal', 'Sagar', 'Neha', 'Meghna', 'Rajesh', 'Chetan',
    ];
    const suggestedName = seedNames[Math.floor(Math.random() * seedNames.length)];

    const res = await requestGameJson({
      system:
        'Invent a short, fresh, relatable everyday problem for Sketch and Sell. ' +
        'Keep it crisp: 1-2 short sentences (max 140 chars) that players can read in 4 seconds. ' +
        'Avoid clichés like cold tea, foggy glasses, lost keys, mosquitoes, or flipped umbrellas. ' +
        'Reply JSON: {"name":"first name","title":"2-4 word title","problem":"1-2 short sentences <=140 chars"}',
      contextSummary: `Category: ${domain}. Use customer name: ${suggestedName}. Avoid topics: ${avoid || 'none'}. Seed: ${Math.floor(Math.random() * 99999)}.`,
      userText: 'Create a short, fresh problem statement for a customer.',
      maxOutputTokens: 160,
      temperature: 0.95,
      validate: (obj) => {
        const name = String(obj.name || suggestedName).trim();
        const title = String(obj.title || '').trim();
        const problem = String(obj.problem || '').trim();
        if (!name || !problem || problem.length < 16) return null;
        return {
          name: name.slice(0, 24),
          title: (title || 'Everyday Problem').slice(0, 44),
          problem: problem.slice(0, 160),
        };
      },
    });

    if (destroyed) return;

    if (!res.ok) {
      state.phase = 'problem_error';
      state.errorMessage = res.message || 'Could not load a customer right now.';
      render();
      return;
    }

    recentTopics.push(res.data.title);
    if (recentTopics.length > 10) recentTopics.shift();

    state.customer = { ...res.data, variant };
    state.customerLine = res.data.problem;
    // Show problem first with NO timer running so player has plenty of time to read!
    state.phase = 'problem_read';
    playChime('tap');
    render();
  }

  function clearTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function cleanupComposer() {
    if (composerHandle) {
      composerHandle.cleanup();
      composerHandle = null;
    }
  }

  function setMoodFromInterest(val) {
    if (val >= 80) return 'excited';
    if (val >= 65) return 'happy';
    if (val >= 45) return 'neutral';
    if (val >= 30) return 'skeptical';
    return 'sad';
  }

  async function analyzeImage(dataUrl, source) {
    clearTimer();
    state.imageDataUrl = dataUrl;
    state.source = source;
    state.phase = 'analyzing';
    render();

    const isPhoto = source === 'photo';
    const system = isPhoto
      ? 'You inspect a player-uploaded photo for Sketch and Sell. Describe the object in clear, vivid detail (shape, materials, features, how it might solve the customer problem). Be playful, honest, concise.'
      : 'You are a playful customer inspecting a quick 30-second doodle meant to solve your problem. Guess what it is, rate clarity, and ask one short curious question.';

    const schema = isPhoto
      ? 'Reply JSON: {"description":"2 concise sentences describing what is clearly visible (under 65 words)","guess":"short 2-5 word label","sketch":"clear|partial|unclear","say":"short customer reaction <=16 words"}'
      : 'Reply JSON: {"guess":"short funny guess <=8 words","description":"1-2 concise sentences (under 50 words)","sketch":"clear|partial|unclear","say":"short customer question <=16 words"}';

    const res = await requestGameJson({
      system: `${system} ${schema}`,
      contextSummary: `Customer problem: "${state.customer.problem}"`,
      userText: isPhoto
        ? 'Write a proper detailed description of this uploaded photo and give your first customer reaction.'
        : 'Look at this sketch. What is it, how clear is it for the problem, and ask a question.',
      imageDataUrl: dataUrl,
      maxOutputTokens: isPhoto ? 340 : 240,
      temperature: 0.65,
      validate: (obj) => {
        const quality = ['clear', 'partial', 'unclear'].includes(obj.sketch) ? obj.sketch : 'partial';
        const guess = String(obj.guess || '').trim();
        const say = String(obj.say || '').trim();
        const description = String(obj.description || guess || '').trim();
        if (!guess && !description) return null;
        return {
          sketch: quality,
          guess: guess.slice(0, 80) || 'Mystery gadget',
          description: description.slice(0, MAX_ITEM_DESC_CHARS) || guess,
          say: say.slice(0, 140) || 'Ooh, interesting! How does it actually work?',
        };
      },
    });

    if (destroyed) return;

    if (!res.ok) {
      showToast(res.message, 'warn');
      state.phase = 'create';
      state.imageDataUrl = null;
      render();
      return;
    }

    state.sketchQuality = res.data.sketch;
    state.guess = res.data.guess;
    state.description = res.data.description;
    state.interest = SKETCH_START_INTEREST[res.data.sketch] ?? 45;
    state.customerLine = res.data.say;
    state.customerMood = res.data.sketch === 'clear' ? 'happy' : res.data.sketch === 'unclear' ? 'confused' : 'neutral';
    state.history = [{ role: 'assistant', content: `Guess: ${state.guess}. ${state.customerLine}` }];
    state.chatLog = [
      { role: 'ai', speaker: state.customer.name, text: state.customer.problem },
      { role: 'ai', speaker: state.customer.name, tag: state.guess, text: state.customerLine },
    ];

    // If user uploaded a photo, show the detailed AI description confirmation first
    if (source === 'photo') {
      state.phase = 'describe';
    } else {
      state.phase = 'sell';
    }
    playChime(res.data.sketch === 'clear' ? 'good' : 'tap');
    render();
  }

  async function submitPitch(message) {
    if (state.sending || state.phase !== 'sell') return;
    state.sending = true;
    const userLine = message.trim();
    state.chatLog.push({ role: 'user', speaker: 'You', text: userLine });
    render();

    const system =
      'You are the customer in Sketch and Sell. Remember earlier messages in chat history. ' +
      'Rate how convincingly the player explains and sells their invention to solve your problem. ' +
      'Ratings: great (clears doubt, creative, persuasive), good (reasonable), weak (vague), bad (nonsense/rude/irrelevant). ' +
      'Reply JSON: {"rating":"great|good|weak|bad","say":"brief natural customer reply <=18 words"}';

    const turnsLeftAfter = MAX_SELL_TURNS - (state.turnsUsed + 1);
    const contextSummary = `Problem:"${state.customer.problem}". Item:"${state.guess}". Desc:"${state.description.slice(0, MAX_ITEM_DESC_CHARS)}". Interest:${state.interest}. TurnsLeft:${turnsLeftAfter}`;

    const res = await requestGameJson({
      system,
      contextSummary,
      history: state.history.slice(-8),
      userText: userLine,
      maxOutputTokens: 220,
      temperature: 0.7,
      validate: (obj) => {
        if (!['great', 'good', 'weak', 'bad'].includes(obj.rating)) return null;
        const say = String(obj.say || '').trim();
        if (!say) return null;
        return { rating: obj.rating, say: say.slice(0, 160) };
      },
    });

    if (destroyed) return;
    state.sending = false;

    if (!res.ok) {
      state.chatLog.pop();
      if (res.code === 'INVALID_JSON') {
        state.customerLine = 'Say that again? I didn’t quite catch that.';
        state.customerMood = 'confused';
      } else {
        showToast(res.message, 'warn');
      }
      render();
      return;
    }

    const delta = RATING_DELTA[res.data.rating] ?? 0;
    state.interest = clamp(state.interest + delta, 0, 100);
    state.lastRating = res.data.rating;
    state.customerLine = res.data.say;
    state.customerMood =
      res.data.rating === 'great'
        ? 'excited'
        : res.data.rating === 'good'
        ? 'happy'
        : res.data.rating === 'bad'
        ? 'skeptical'
        : setMoodFromInterest(state.interest);
    state.turnsUsed += 1;
    state.chatLog.push({ role: 'ai', speaker: state.customer.name, rating: res.data.rating, text: res.data.say });
    state.history.push({ role: 'user', content: userLine });
    state.history.push({ role: 'assistant', content: res.data.say });

    playChime(delta > 0 ? 'good' : delta < 0 ? 'bad' : 'tap');

    if (state.turnsUsed >= MAX_SELL_TURNS) {
      state.phase = 'end';
      if (state.interest >= 70) {
        state.earned = state.interest * 2;
        addToWallet(state.earned);
        bumpStat('sketchWins');
        onWalletChange?.();
        state.customerMood = 'excited';
        playChime('win');
      } else {
        state.earned = 0;
        state.customerMood = 'sad';
      }
    }
    render();
  }

  function setupPad(canvas) {
    const ctx = canvas.getContext('2d');
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width || 320));
    const cssH = Math.max(190, Math.round(rect.height || 230));
    canvas.width = Math.round(cssW * ratio);
    canvas.height = Math.round(cssH * ratio);
    ctx.scale(ratio, ratio);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const snapshots = [];
    const saveSnapshot = () => {
      try {
        if (snapshots.length >= 12) snapshots.shift();
        snapshots.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      } catch {
        // Ignore
      }
    };
    saveSnapshot();

    let drawing = false;
    let lastX = 0;
    let lastY = 0;

    const getPos = (e) => {
      const b = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - b.left) / b.width) * cssW,
        y: ((e.clientY - b.top) / b.height) * cssH,
      };
    };

    const start = (e) => {
      e.preventDefault();
      drawing = true;
      canvas.setPointerCapture?.(e.pointerId);
      const p = getPos(e);
      lastX = p.x;
      lastY = p.y;
      ctx.beginPath();
      ctx.strokeStyle = state.tool === 'eraser' ? '#FFFFFF' : state.color;
      ctx.lineWidth = state.tool === 'eraser' ? 20 : 4;
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(lastX + 0.1, lastY + 0.1);
      ctx.stroke();
    };

    const move = (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = getPos(e);
      ctx.beginPath();
      ctx.strokeStyle = state.tool === 'eraser' ? '#FFFFFF' : state.color;
      ctx.lineWidth = state.tool === 'eraser' ? 20 : 4;
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      lastX = p.x;
      lastY = p.y;
    };

    const stop = () => {
      if (!drawing) return;
      drawing = false;
      saveSnapshot();
    };

    canvas.addEventListener('pointerdown', start);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);

    return {
      clear: () => {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cssW, cssH);
        saveSnapshot();
      },
      undo: () => {
        if (snapshots.length <= 1) return;
        snapshots.pop();
        const prev = snapshots[snapshots.length - 1];
        ctx.putImageData(prev, 0, 0);
      },
    };
  }

  function render() {
    cleanupComposer();
    const { phase, customer } = state;

    if (phase === 'loading_problem') {
      root.innerHTML = `
      <div class="game-layout theme-sketch">
        <div class="game-stage center-stage">
          <div class="loading-card">
            <div class="spinner"></div>
            <h3>Finding a customer…</h3>
            <p class="muted">Hang tight for just a moment.</p>
          </div>
        </div>
      </div>`;
      return;
    }

    if (phase === 'problem_error') {
      root.innerHTML = `
      <div class="game-layout theme-sketch">
        <div class="game-stage center-stage">
          <div class="result-card">
            <h2>Couldn’t load a customer</h2>
            <p class="result-quote">${escapeHtml(state.errorMessage)}</p>
            <div class="btn-row">
              <button type="button" class="btn btn-outline" id="ss-err-hub">Main Menu</button>
              <button type="button" class="btn btn-primary" id="ss-err-retry">Try Again</button>
            </div>
          </div>
        </div>
      </div>`;
      root.querySelector('#ss-err-hub')?.addEventListener('click', () => onExit?.());
      root.querySelector('#ss-err-retry')?.addEventListener('click', () => generateProblem());
      return;
    }

    if (phase === 'problem_read') {
      root.innerHTML = `
      <div class="game-layout theme-sketch">
        <div class="game-stage center-stage">
          <div class="result-card">
            <div class="char-frame char-lg">${renderCustomerSvg({ mood: 'neutral', variant: customer.variant })}</div>
            <span class="pill-soft">${escapeHtml(customer.name)} · ${escapeHtml(customer.title || 'Problem')}</span>
            <h2 style="font-size:1.22rem;line-height:1.35;">“${escapeHtml(customer.problem)}”</h2>
            <p class="result-quote">Take your time reading. The 30-second timer starts when you tap <strong>Start</strong>.</p>
            <div class="btn-row">
              <button type="button" class="btn btn-outline" id="ss-read-new">New Problem</button>
              <button type="button" class="btn btn-primary" id="ss-read-start">Start (30s) →</button>
            </div>
            <label class="btn btn-outline btn-block upload-label" style="margin-top:2px;">
              <input type="file" id="ss-read-photo" accept="image/*" hidden />
              Upload Photo Instead
            </label>
          </div>
        </div>
      </div>`;

      root.querySelector('#ss-read-new')?.addEventListener('click', () => {
        playChime('tap');
        generateProblem();
      });
      root.querySelector('#ss-read-start')?.addEventListener('click', () => {
        state.timeLeft = DRAW_SECONDS;
        state.phase = 'create';
        playChime('tap');
        render();
      });
      root.querySelector('#ss-read-photo')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await resizeImageFile(file, 512, 0.68);
          playChime('tap');
          analyzeImage(dataUrl, 'photo');
        } catch (err) {
          showToast(err.message || 'Could not load image.', 'warn');
        }
      });
      return;
    }

    if (phase === 'create') {
      root.innerHTML = `
      <div class="game-layout theme-sketch">
        <div class="game-stage">
          <div class="character-row">
            <div class="char-frame">${renderCustomerSvg({ mood: 'neutral', variant: customer.variant })}</div>
            <div class="speech-bubble">
              <div class="bubble-head">
                <span class="speaker-name">${escapeHtml(customer.name)} · ${escapeHtml(customer.title || 'Problem')}</span>
                <button type="button" class="mini-action" id="ss-new-prob">New</button>
              </div>
              <p>“${escapeHtml(customer.problem)}”</p>
            </div>
          </div>

          <div class="pad-card">
            <div class="pad-header">
              <span class="pill-soft">Sketch your fix</span>
              <span class="timer-pill ${state.timeLeft <= 8 ? 'is-urgent' : ''}" id="ss-timer">${state.timeLeft}s</span>
            </div>
            <div class="canvas-wrap">
              <canvas id="ss-canvas" class="draw-canvas" aria-label="Drawing pad"></canvas>
            </div>
            <div class="pad-toolbar">
              <div class="tool-group">
                <button type="button" class="tool-btn ${state.tool === 'pen' ? 'is-active' : ''}" data-tool="pen">Pen</button>
                <button type="button" class="tool-btn ${state.tool === 'eraser' ? 'is-active' : ''}" data-tool="eraser">Erase</button>
                <button type="button" class="tool-btn" id="ss-undo" aria-label="Undo">Undo</button>
                <button type="button" class="tool-btn" id="ss-clear">Clear</button>
              </div>
              <div class="color-group">
                ${['#1E2430', '#F97316', '#2563EB', '#16A34A']
                  .map(
                    (c) =>
                      `<button type="button" class="swatch ${state.color === c && state.tool === 'pen' ? 'is-active' : ''}" data-color="${c}" style="background:${c}" aria-label="Ink color"></button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="pad-actions">
              <label class="btn btn-outline upload-label">
                <input type="file" id="ss-photo" accept="image/*" hidden />
                Upload Photo
              </label>
              <button type="button" class="btn btn-primary" id="ss-done">Show Customer</button>
            </div>
          </div>
        </div>
      </div>`;

      const canvas = root.querySelector('#ss-canvas');
      const pad = setupPad(canvas);

      clearTimer();
      timerId = setInterval(() => {
        if (destroyed || state.phase !== 'create') {
          clearTimer();
          return;
        }
        state.timeLeft -= 1;
        const timerEl = root.querySelector('#ss-timer');
        if (timerEl) {
          timerEl.textContent = `${Math.max(0, state.timeLeft)}s`;
          timerEl.classList.toggle('is-urgent', state.timeLeft <= 8);
        }
        if (state.timeLeft <= 0) {
          clearTimer();
          if (isCanvasBlank(canvas)) {
            showToast('Time up! Draw something or upload a photo.', 'warn');
            state.timeLeft = DRAW_SECONDS;
            if (timerEl) timerEl.textContent = `${state.timeLeft}s`;
          } else {
            analyzeImage(canvasToCompactJpeg(canvas, 480, 0.7), 'sketch');
          }
        }
      }, 1000);

      root.querySelectorAll('[data-tool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.tool = btn.getAttribute('data-tool');
          root.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('is-active', b === btn));
        });
      });

      root.querySelectorAll('[data-color]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.color = btn.getAttribute('data-color');
          state.tool = 'pen';
          root.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('is-active', b === btn));
          root.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('is-active', b.getAttribute('data-tool') === 'pen'));
        });
      });

      root.querySelector('#ss-new-prob')?.addEventListener('click', () => {
        playChime('tap');
        generateProblem();
      });
      root.querySelector('#ss-undo')?.addEventListener('click', () => pad.undo());
      root.querySelector('#ss-clear')?.addEventListener('click', () => pad.clear());

      root.querySelector('#ss-done')?.addEventListener('click', () => {
        if (isCanvasBlank(canvas)) {
          showToast('Draw a quick idea first, or upload a photo!', 'warn');
          return;
        }
        playChime('tap');
        analyzeImage(canvasToCompactJpeg(canvas, 480, 0.7), 'sketch');
      });

      root.querySelector('#ss-photo')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await resizeImageFile(file, 512, 0.68);
          playChime('tap');
          analyzeImage(dataUrl, 'photo');
        } catch (err) {
          showToast(err.message || 'Could not load image.', 'warn');
        }
      });
      return;
    }

    if (phase === 'analyzing') {
      root.innerHTML = `
      <div class="game-layout theme-sketch">
        <div class="game-stage center-stage">
          <div class="char-frame char-lg is-bobbing">${renderCustomerSvg({ mood: 'confused', variant: customer.variant })}</div>
          <div class="loading-card">
            <div class="spinner"></div>
            <h3>${escapeHtml(customer.name)} is taking a look…</h3>
            <p class="muted">Hang tight for just a moment.</p>
          </div>
        </div>
      </div>`;
      return;
    }

    if (phase === 'describe') {
      const qualCls = state.sketchQuality === 'clear' ? 'badge-great' : state.sketchQuality === 'partial' ? 'badge-good' : 'badge-weak';
      root.innerHTML = `
      <div class="game-layout theme-sketch">
        <div class="game-stage">
          <div class="describe-card">
            <div class="describe-top">
              ${state.imageDataUrl ? `<img src="${state.imageDataUrl}" alt="Uploaded invention" class="preview-thumb" />` : ''}
              <div>
                <span class="rating-badge ${qualCls}">${escapeHtml(state.sketchQuality)} match</span>
                <h3>${escapeHtml(state.guess)}</h3>
                <p class="muted">Start interest: <strong>${state.interest}/100</strong></p>
              </div>
            </div>
            <label class="field-label" for="ss-desc-edit">Item Note</label>
            <textarea id="ss-desc-edit" class="field-textarea" rows="3" maxlength="${MAX_ITEM_DESC_CHARS}">${escapeHtml(state.description)}</textarea>
            <div class="speech-bubble subtle-bubble">
              <div class="speaker-name">${escapeHtml(customer.name)} says</div>
              <p>“${escapeHtml(state.customerLine)}”</p>
            </div>
            <div class="btn-row">
              <button type="button" class="btn btn-outline" id="ss-redo">Change Photo</button>
              <button type="button" class="btn btn-primary" id="ss-proceed">Start Selling →</button>
            </div>
          </div>
        </div>
      </div>`;

      root.querySelector('#ss-redo')?.addEventListener('click', () => {
        state.phase = 'create';
        state.timeLeft = DRAW_SECONDS;
        render();
      });
      root.querySelector('#ss-proceed')?.addEventListener('click', () => {
        const edited = root.querySelector('#ss-desc-edit')?.value.trim();
        if (edited) state.description = edited.slice(0, MAX_ITEM_DESC_CHARS);
        state.phase = 'sell';
        playChime('tap');
        render();
      });
      return;
    }

    if (phase === 'sell') {
      const rm = ratingMeta(state.lastRating);
      const turnsLeft = MAX_SELL_TURNS - state.turnsUsed;
      const pct = clamp(state.interest, 0, 100);
      const barCls = pct >= 70 ? 'is-high' : pct >= 45 ? 'is-mid' : 'is-low';

      root.innerHTML = `
      <div class="game-layout theme-sketch">
        <div class="game-stage">
          <div class="meter-card">
            <div class="meter-row">
              <span class="meter-label">Interest</span>
              <span class="meter-value">${pct}% <small>(need 70%)</small></span>
            </div>
            <div class="meter-track">
              <div class="meter-fill ${barCls}" style="width:${pct}%"></div>
              <div class="meter-goal" style="left:70%" title="Sale threshold 70%"></div>
            </div>
            <div class="meta-strip">
              <span class="mini-pill">Turns left: ${turnsLeft}/${MAX_SELL_TURNS}</span>
              ${state.guess ? `<span class="mini-pill mini-pill-accent">“${escapeHtml(state.guess)}”</span>` : ''}
            </div>
          </div>

          <div class="character-row">
            <div class="char-frame ${state.sending ? 'is-bobbing' : ''}">${renderCustomerSvg({ mood: state.customerMood, variant: customer.variant })}</div>
            <div class="speech-bubble bubble-pop">
              <div class="bubble-head">
                <span class="speaker-name">${escapeHtml(customer.name)}</span>
                ${rm.label ? `<span class="rating-badge ${rm.cls}">${rm.label}</span>` : ''}
              </div>
              <p>${state.sending ? 'Thinking…' : `“${escapeHtml(state.customerLine)}”`}</p>
            </div>
          </div>

          ${renderChatHistoryHtml(state.chatLog, { id: 'ss-log' })}
        </div>

        ${renderComposerHtml({
          idPrefix: 'ss',
          placeholder: 'Explain why it solves their problem…',
          disabled: state.sending,
        })}
      </div>`;

      scrollChatToBottom(root, 'ss-log');

      composerHandle = bindComposer(root, {
        idPrefix: 'ss',
        onSubmit: submitPitch,
      });
      return;
    }

    // End phase
    const won = state.interest >= 70;
    root.innerHTML = `
    <div class="game-layout theme-sketch">
      <div class="game-stage center-stage">
        <div class="result-card ${won ? 'is-win' : 'is-loss'}">
          <div class="char-frame char-lg">${renderCustomerSvg({ mood: won ? 'excited' : 'sad', variant: customer.variant })}</div>
          <span class="rating-badge ${won ? 'badge-great' : 'badge-bad'}">${won ? 'SOLD!' : 'NO DEAL'}</span>
          <h2>${won ? `Earned ${formatRupees(state.earned)}` : `${escapeHtml(customer.name)} walked away`}</h2>
          <p class="result-quote">“${escapeHtml(state.customerLine)}”</p>
          <div class="result-stats">
            <div><span>Final Interest</span><strong>${state.interest}%</strong></div>
            <div><span>Item</span><strong>${escapeHtml(state.guess || 'Invention')}</strong></div>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-outline" id="ss-hub">Main Menu</button>
            <button type="button" class="btn btn-primary" id="ss-again">Play Again</button>
          </div>
        </div>
      </div>
    </div>`;

    root.querySelector('#ss-hub')?.addEventListener('click', () => onExit?.());
    root.querySelector('#ss-again')?.addEventListener('click', () => {
      generateProblem();
    });
  }

  generateProblem();

  return {
    title: 'Sketch & Sell',
    destroy: () => {
      destroyed = true;
      clearTimer();
      cleanupComposer();
    },
  };
}
