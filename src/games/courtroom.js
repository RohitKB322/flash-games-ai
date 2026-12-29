import { requestGameJson } from '../ai.js?v=8';
import { renderJudgeSvg, renderOpponentSvg } from '../characters.js?v=8';
import { addToWallet, bumpStat } from '../storage.js?v=8';
import {
  escapeHtml,
  clamp,
  formatRupees,
  ratingMeta,
  showToast,
  playChime,
  renderChatHistoryHtml,
  scrollChatToBottom,
  renderComposerHtml,
  bindComposer,
} from '../ui.js?v=8';

const CASE_THEMES = ['Surprise', 'Mystery', 'College', 'Office', 'Neighbourhood'];
const INDIAN_NAMES = [
  'Aarav', 'Ishaan', 'Vihaan', 'Aditya', 'Pranav', 'Karthik', 'Harish', 'Deepak',
  'Suresh', 'Manoj', 'Nikhil', 'Ramesh', 'Ganesh', 'Ashwin', 'Vivek', 'Sagar',
  'Kunal', 'Chetan', 'Rajesh', 'Ajay', 'Sanjay', 'Varun', 'Tanvi', 'Anjali',
  'Kavita', 'Pooja', 'Shreya', 'Meenakshi', 'Deepika', 'Ritu', 'Sunita', 'Pallavi',
  'Rekha', 'Swati', 'Aditi', 'Bhavna', 'Shruti', 'Gayatri', 'Nandini', 'Kiran',
];
const ROUND_LABELS = ['Opening', 'Evidence 1', 'Evidence 2', 'Evidence 3', 'Closing'];
const RATING_DELTA = { strong: 12, good: 6, weak: 0, irrelevant: -6, contradicts: -12 };
const EVIDENCE_BONUS = 5;
const WIN_REWARD = 120;

export function mountCourtroom(root, { onExit, onWalletChange }) {
  let state = {
    phase: 'empty', // empty | generating | brief | trial | end
    caseData: null,
  };
  let selectedTheme = 'Surprise';
  let recentTitles = [];
  let recentClients = [];
  let composerHandle = null;
  let destroyed = false;

  function createInitialState(caseData) {
    return {
      phase: 'brief', // brief | generating | trial | end
      caseData,
      round: 0,
      favour: 50,
      warnings: 0,
      selectedEvidenceId: null,
      creditedEvidence: [],
      judgeMood: 'neutral',
      judgeLine: 'Court is in session. Present your opening argument, counsel.',
      opponentMood: 'smug',
      opponentLine: `The case against ${caseData.client} is open and shut!`,
      lastRating: null,
      lastBonus: false,
      history: [],
      chatLog: [
        { role: 'ai', speaker: 'Judge', text: 'Court is in session. Present your opening argument, counsel.' },
        { role: 'ai', speaker: 'Prosecutor', tone: 'opp', text: `The case against ${caseData.client} is open and shut!` },
      ],
      sending: false,
      outcome: null,
      endReason: '',
    };
  }

  function cleanupComposer() {
    if (composerHandle) {
      composerHandle.cleanup();
      composerHandle = null;
    }
  }

  async function generateDynamicCase(theme = selectedTheme) {
    state.phase = 'generating';
    render();

    const avoidList = recentTitles.slice(-6).join(', ');
    const namePool = INDIAN_NAMES.filter((n) => !recentClients.includes(n));
    const chosenClient = (namePool.length ? namePool : INDIAN_NAMES)[
      Math.floor(Math.random() * (namePool.length ? namePool.length : INDIAN_NAMES.length))
    ];
    const themePrompt = theme === 'Surprise' ? 'a fun quirky everyday Indian courtroom dispute' : `a fun quirky Indian ${theme.toLowerCase()}-themed dispute`;

    const res = await requestGameJson({
      system:
        'Create a funny, crisp Indian courtroom defense case where the defendant is actually innocent. ' +
        'Include 3 distinct logical evidence cards that clear the client when connected. Use natural Indian names and settings. ' +
        'Reply JSON: {"title":"3-5 word title","client":"single Indian first name","accusation":"1 clear sentence","truth":"1 sentence real explanation","facts":"<=280 chars summary of fixed facts","evidence":[{"id":"e1","title":"2-3 words","summary":"<=65 chars"},{"id":"e2","title":"2-3 words","summary":"<=65 chars"},{"id":"e3","title":"2-3 words","summary":"<=65 chars"}]}',
      contextSummary: `Theme: ${themePrompt}. Defendant name MUST be: ${chosenClient}. Avoid clients: ${recentClients.slice(-10).join(', ') || 'none'}. Avoid titles: ${avoidList || 'none'}. Seed: ${Math.floor(Math.random() * 99999)}.`,
      userText: 'Generate a fresh, clever courtroom case.',
      maxOutputTokens: 380,
      temperature: 0.9,
      validate: (obj) => {
        const title = String(obj.title || '').trim();
        const client = String(obj.client || '').trim();
        const accusation = String(obj.accusation || '').trim();
        const truth = String(obj.truth || '').trim();
        const facts = String(obj.facts || '').trim();
        const ev = Array.isArray(obj.evidence) ? obj.evidence.slice(0, 3) : [];
        if (!title || !client || !accusation || !truth || ev.length < 3) return null;
        const cleanEv = ev.map((item, idx) => ({
          id: `e${idx + 1}`,
          title: String(item?.title || `Exhibit ${idx + 1}`).trim().slice(0, 28),
          summary: String(item?.summary || '').trim().slice(0, 90),
        }));
        if (cleanEv.some((e) => !e.summary)) return null;
        return {
          id: `dyn-${Date.now()}`,
          title: title.slice(0, 48),
          client: client.slice(0, 24),
          accusation: accusation.slice(0, 180),
          truth: truth.slice(0, 180),
          facts: (facts || `${accusation} ${cleanEv.map((e) => e.summary).join(' ')}`).slice(0, 300),
          evidence: cleanEv,
        };
      },
    });

    if (destroyed) return;

    if (!res.ok) {
      showToast(res.message || 'Could not generate a new case right now.', 'warn');
      state.phase = state.caseData ? 'brief' : 'empty';
      render();
      return;
    }

    recentTitles.push(res.data.title);
    if (recentTitles.length > 8) recentTitles.shift();
    recentClients.push(res.data.client);
    if (recentClients.length > 15) recentClients.shift();
    state = createInitialState(res.data);
    playChime('good');
    render();
  }

  async function submitArgument(message) {
    if (state.sending || state.phase !== 'trial') return;
    state.sending = true;
    const text = message.trim();
    const attached = state.caseData.evidence.find((e) => e.id === state.selectedEvidenceId) || null;

    state.chatLog.push({
      role: 'user',
      speaker: 'You',
      tag: attached ? attached.title : '',
      text,
    });
    render();

    const system =
      'You play Judge + Opposing Lawyer in a courtroom game. Player defends the client. ' +
      'NEVER invent new evidence. Stick strictly to the case facts and remember what was already argued in chat history. ' +
      'Rate player argument: strong, good, weak, irrelevant, or contradicts. ' +
      'Set warning:true ONLY for abuse, threats, or total gibberish. ' +
      'Reply JSON: {"rating":"strong|good|weak|irrelevant|contradicts","judge_says":"<=15 words","warning":false,"opponent_says":"<=15 words"}';

    const ctx = `Case:${state.caseData.title}. Facts:${state.caseData.facts} Round:${ROUND_LABELS[state.round]}. Favour:${state.favour}. Cited:${attached ? `${attached.title} (${attached.summary})` : 'none'}`;

    const res = await requestGameJson({
      system,
      contextSummary: ctx,
      history: state.history.slice(-10),
      userText: attached ? `[Citing ${attached.title}] ${text}` : text,
      maxOutputTokens: 260,
      temperature: 0.65,
      validate: (obj) => {
        if (!['strong', 'good', 'weak', 'irrelevant', 'contradicts'].includes(obj.rating)) return null;
        const j = String(obj.judge_says || '').trim();
        const o = String(obj.opponent_says || '').trim();
        if (!j && !o) return null;
        return {
          rating: obj.rating,
          judge_says: (j || 'Noted, counsel.').slice(0, 140),
          warning: Boolean(obj.warning),
          opponent_says: (o || 'I still object!').slice(0, 140),
        };
      },
    });

    if (destroyed) return;
    state.sending = false;

    if (!res.ok) {
      // Remove optimistic user message if request completely failed without penalty
      state.chatLog.pop();
      if (res.code === 'INVALID_JSON') {
        state.judgeLine = 'Say that again for the record, counsel. No penalty.';
        state.judgeMood = 'surprised';
      } else {
        showToast(res.message, 'warn');
      }
      render();
      return;
    }

    const r = res.data;
    let delta = RATING_DELTA[r.rating] ?? 0;
    let bonus = false;
    if (
      attached &&
      (r.rating === 'good' || r.rating === 'strong') &&
      !state.creditedEvidence.includes(attached.id)
    ) {
      state.creditedEvidence.push(attached.id);
      delta += EVIDENCE_BONUS;
      bonus = true;
    }

    state.favour = clamp(state.favour + delta, 0, 100);
    if (r.warning) state.warnings += 1;
    state.lastRating = r.rating;
    state.lastBonus = bonus;
    state.judgeLine = r.judge_says;
    state.opponentLine = r.opponent_says;

    state.judgeMood = r.warning
      ? 'angry'
      : r.rating === 'strong'
      ? 'happy'
      : r.rating === 'good'
      ? 'neutral'
      : r.rating === 'contradicts'
      ? 'stern'
      : 'neutral';
    state.opponentMood = r.rating === 'strong' ? 'nervous' : r.rating === 'good' ? 'neutral' : 'smug';

    state.chatLog.push({
      role: 'ai',
      speaker: 'Judge',
      rating: r.rating,
      tag: bonus ? '+5 Evidence' : r.warning ? 'Warning' : '',
      text: r.judge_says,
    });
    state.chatLog.push({
      role: 'ai',
      speaker: 'Prosecutor',
      tone: 'opp',
      text: r.opponent_says,
    });

    state.history.push({ role: 'user', content: attached ? `[${attached.title}] ${text}` : text });
    state.history.push({ role: 'assistant', content: `Judge(${r.rating}): ${r.judge_says} Opp: ${r.opponent_says}` });
    state.selectedEvidenceId = null;

    playChime(r.warning || delta < 0 ? 'bad' : delta > 0 ? 'good' : 'tap');

    if (state.favour >= 85) {
      finish('win', 'The judge saw through the accusation early! Not guilty!');
    } else if (state.warnings >= 3) {
      finish('loss', 'Held in contempt after 3 warnings.');
    } else if (state.favour <= 15) {
      finish('loss', 'The court lost faith in the defense.');
    } else if (state.round >= ROUND_LABELS.length - 1) {
      if (state.favour > 50) {
        finish('win', `Final verdict: ${state.caseData.client} is NOT GUILTY!`);
      } else {
        finish('loss', `Final verdict: ${state.caseData.client} was found guilty.`);
      }
    } else {
      state.round += 1;
    }

    render();
  }

  function finish(outcome, reason) {
    state.phase = 'end';
    state.outcome = outcome;
    state.endReason = reason;
    if (outcome === 'win') {
      state.judgeMood = 'happy';
      state.opponentMood = 'nervous';
      addToWallet(WIN_REWARD);
      bumpStat('courtWins');
      onWalletChange?.();
      playChime('win');
    } else {
      state.judgeMood = 'stern';
      state.opponentMood = 'smug';
    }
  }

  function render() {
    cleanupComposer();
    const { phase, caseData } = state;

    if (phase === 'empty') {
      root.innerHTML = `
      <div class="game-layout theme-court">
        <div class="game-stage center-stage">
          <div class="result-card">
            <div class="char-frame char-lg">${renderJudgeSvg({ mood: 'neutral' })}</div>
            <span class="pill-soft">Defense Counsel</span>
            <h2>Courtroom</h2>
            <p class="result-quote">Pick a theme and draw a fresh case to defend.</p>
            <div class="case-theme-pills" style="justify-content:center;flex-wrap:wrap;margin:6px 0 8px;">
              ${CASE_THEMES.map(
                (t) =>
                  `<button type="button" class="case-tab ${t === selectedTheme ? 'is-active' : ''}" data-theme="${t}">${t}</button>`
              ).join('')}
            </div>
            <button type="button" class="btn btn-primary btn-block" id="ct-generate">New Case</button>
          </div>
        </div>
      </div>`;

      root.querySelectorAll('[data-theme]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedTheme = btn.getAttribute('data-theme') || 'Surprise';
          root.querySelectorAll('[data-theme]').forEach((b) =>
            b.classList.toggle('is-active', b.getAttribute('data-theme') === selectedTheme)
          );
        });
      });

      root.querySelector('#ct-generate')?.addEventListener('click', () => {
        playChime('tap');
        generateDynamicCase(selectedTheme);
      });
      return;
    }

    if (phase === 'generating') {
      root.innerHTML = `
      <div class="game-layout theme-court">
        <div class="game-stage center-stage">
          <div class="char-frame char-lg is-bobbing">${renderJudgeSvg({ mood: 'neutral' })}</div>
          <div class="loading-card">
            <div class="spinner"></div>
            <h3>Drafting a new case…</h3>
            <p class="muted">Hang tight for just a moment.</p>
          </div>
        </div>
      </div>`;
      return;
    }

    if (phase === 'brief') {
      root.innerHTML = `
      <div class="game-layout theme-court">
        <div class="game-stage">
          <div class="case-gen-row">
            <div class="case-theme-pills">
              ${CASE_THEMES.map(
                (t) =>
                  `<button type="button" class="case-tab ${t === selectedTheme ? 'is-active' : ''}" data-theme="${t}">${t}</button>`
              ).join('')}
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="ct-generate">New Case</button>
          </div>

          <div class="brief-card">
            <div class="brief-head">
              <div class="char-frame char-sm">${renderJudgeSvg({ mood: 'neutral' })}</div>
              <div>
                <span class="pill-soft">Case File · Defense</span>
                <h2>${escapeHtml(caseData.title)}</h2>
              </div>
            </div>
            <p class="brief-acc">${escapeHtml(caseData.accusation)}</p>
            <div class="brief-meta">
              <span><strong>Client:</strong> ${escapeHtml(caseData.client)}</span>
              <span><strong>Rounds:</strong> 5</span>
            </div>
            <div class="evidence-preview-list">
              ${caseData.evidence
                .map(
                  (ev) => `
                <div class="evidence-row">
                  <span class="ev-dot"></span>
                  <div>
                    <strong>${escapeHtml(ev.title)}</strong>
                    <div class="muted">${escapeHtml(ev.summary)}</div>
                  </div>
                </div>`
                )
                .join('')}
            </div>
            <button type="button" class="btn btn-primary btn-block" id="ct-start">Begin Trial</button>
          </div>
        </div>
      </div>`;

      root.querySelectorAll('[data-theme]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedTheme = btn.getAttribute('data-theme') || 'Surprise';
          root.querySelectorAll('[data-theme]').forEach((b) =>
            b.classList.toggle('is-active', b.getAttribute('data-theme') === selectedTheme)
          );
        });
      });

      root.querySelector('#ct-generate')?.addEventListener('click', () => {
        playChime('tap');
        generateDynamicCase(selectedTheme);
      });

      root.querySelector('#ct-start')?.addEventListener('click', () => {
        state.phase = 'trial';
        playChime('tap');
        render();
      });
      return;
    }

    if (phase === 'trial') {
      const rm = ratingMeta(state.lastRating);
      const pct = clamp(state.favour, 0, 100);
      const barCls = pct >= 60 ? 'is-high' : pct >= 40 ? 'is-mid' : 'is-low';

      root.innerHTML = `
      <div class="game-layout theme-court">
        <div class="game-stage">
          <div class="meter-card">
            <div class="meter-row">
              <span class="meter-label">Judge Favour</span>
              <span class="meter-value">${pct}% <small>· ${ROUND_LABELS[state.round]} (${state.round + 1}/5)</small></span>
            </div>
            <div class="meter-track">
              <div class="meter-fill ${barCls}" style="width:${pct}%"></div>
              <div class="meter-goal" style="left:50%" title="Need >50% after round 5"></div>
            </div>
            <div class="meta-strip">
              <span class="mini-pill ${state.warnings > 0 ? 'mini-pill-warn' : ''}">Warnings: ${state.warnings}/3</span>
              ${state.lastBonus ? `<span class="mini-pill mini-pill-good">Evidence +5!</span>` : ''}
            </div>
          </div>

          <div class="court-duo">
            <div class="character-row compact-row">
              <div class="char-frame char-sm ${state.sending ? 'is-bobbing' : ''}">${renderJudgeSvg({ mood: state.judgeMood })}</div>
              <div class="speech-bubble bubble-pop">
                <div class="bubble-head">
                  <span class="speaker-name">Judge</span>
                  ${rm.label ? `<span class="rating-badge ${rm.cls}">${rm.label}</span>` : ''}
                </div>
                <p>${state.sending ? 'Weighing your argument…' : `“${escapeHtml(state.judgeLine)}”`}</p>
              </div>
            </div>
            <div class="character-row compact-row reverse-row">
              <div class="char-frame char-xs">${renderOpponentSvg({ mood: state.opponentMood })}</div>
              <div class="speech-bubble opp-bubble">
                <div class="speaker-name">Prosecutor</div>
                <p>“${escapeHtml(state.opponentLine)}”</p>
              </div>
            </div>
          </div>

          ${renderChatHistoryHtml(state.chatLog, { id: 'ct-log' })}

          <div class="evidence-strip" aria-label="Evidence cards">
            ${caseData.evidence
              .map((ev) => {
                const used = state.creditedEvidence.includes(ev.id);
                const selected = state.selectedEvidenceId === ev.id;
                return `
                <button type="button" class="ev-card ${selected ? 'is-selected' : ''} ${used ? 'is-used' : ''}" data-ev="${ev.id}" ${state.sending ? 'disabled' : ''}>
                  <span class="ev-title">${escapeHtml(ev.title)} ${used ? '✓' : ''}</span>
                  <span class="ev-desc">${escapeHtml(ev.summary)}</span>
                </button>`;
              })
              .join('')}
          </div>
        </div>

        ${renderComposerHtml({
          idPrefix: 'ct',
          placeholder: state.selectedEvidenceId ? 'Argue using selected evidence…' : `Defend ${caseData.client}…`,
          disabled: state.sending,
        })}
      </div>`;

      scrollChatToBottom(root, 'ct-log');

      root.querySelectorAll('[data-ev]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-ev');
          state.selectedEvidenceId = state.selectedEvidenceId === id ? null : id;
          playChime('tap');
          root.querySelectorAll('[data-ev]').forEach((b) =>
            b.classList.toggle('is-selected', b.getAttribute('data-ev') === state.selectedEvidenceId)
          );
          const inp = root.querySelector('#ct-input');
          if (inp) {
            inp.placeholder = state.selectedEvidenceId
              ? 'Argue using selected evidence…'
              : `Defend ${caseData.client}…`;
            inp.focus();
          }
        });
      });

      composerHandle = bindComposer(root, {
        idPrefix: 'ct',
        onSubmit: submitArgument,
      });
      return;
    }

    // End phase
    const won = state.outcome === 'win';
    root.innerHTML = `
    <div class="game-layout theme-court">
      <div class="game-stage center-stage">
        <div class="result-card ${won ? 'is-win' : 'is-loss'}">
          <div class="char-frame char-lg">${renderJudgeSvg({ mood: won ? 'happy' : 'stern' })}</div>
          <span class="rating-badge ${won ? 'badge-great' : 'badge-bad'}">${won ? 'NOT GUILTY' : 'CASE LOST'}</span>
          <h2>${escapeHtml(state.endReason)}</h2>
          <p class="result-quote"><strong>Actual truth:</strong> ${escapeHtml(caseData.truth)}</p>
          <div class="result-stats">
            <div><span>Favour</span><strong>${state.favour}%</strong></div>
            <div><span>Evidence Used</span><strong>${state.creditedEvidence.length}/3</strong></div>
            ${won ? `<div><span>Fee Earned</span><strong>${formatRupees(WIN_REWARD)}</strong></div>` : `<div><span>Warnings</span><strong>${state.warnings}/3</strong></div>`}
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-outline" id="ct-hub">Main Menu</button>
            <button type="button" class="btn btn-primary" id="ct-next">New Case</button>
          </div>
        </div>
      </div>
    </div>`;

    root.querySelector('#ct-hub')?.addEventListener('click', () => onExit?.());
    root.querySelector('#ct-next')?.addEventListener('click', () => {
      generateDynamicCase(selectedTheme);
    });
  }

  render();

  return {
    title: 'Courtroom',
    destroy: () => {
      destroyed = true;
      cleanupComposer();
    },
  };
}
