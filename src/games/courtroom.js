import { requestGameJson } from '../ai.js';
import { renderJudgeSvg, renderOpponentSvg } from '../characters.js';
import { addToWallet, bumpStat } from '../storage.js';
import {
  escapeHtml,
  clamp,
  formatRupees,
  ratingMeta,
  showToast,
  playChime,
  renderComposerHtml,
  bindComposer,
} from '../ui.js';

const CASES = [
  {
    id: 'mangoes',
    title: 'The Missing Mangoes',
    client: 'Ravi',
    accusation: 'Ravi is accused of stealing all the mangoes from his neighbour’s tree.',
    truth: 'Monkeys took the mangoes between 5 pm and 6 pm while Ravi was away on the bus.',
    facts: 'Neighbour claims Ravi stole mangoes. Bus ticket shows Ravi away 4–8 pm. Gardener says mangoes were there at 5 pm, gone at 6 pm. Photo shows small paw prints on the wall.',
    evidence: [
      { id: 'ticket', title: 'Bus Ticket', summary: 'Ravi was away from 4 pm to 8 pm.' },
      { id: 'gardener', title: 'Gardener Note', summary: 'Mangoes present at 5 pm, gone by 6 pm.' },
      { id: 'paws', title: 'Wall Photo', summary: 'Small paw prints found on the garden wall.' },
    ],
    quickByRound: [
      ['Ravi is innocent—let the facts speak.', 'There is zero proof against my client.'],
      ['The bus ticket puts Ravi away 4 to 8 pm.', 'Check the timing of the theft!'],
      ['The gardener saw mangoes at 5 pm, gone at 6.', 'That’s right during Ravi’s bus trip!'],
      ['Those small paw prints aren’t human!', 'A monkey troop could easily raid the tree.'],
      ['Ravi had no access and paw prints clear him.', 'The evidence proves reasonable doubt—acquit Ravi!'],
    ],
  },
  {
    id: 'samosa',
    title: 'The Midnight Samosa',
    client: 'Nikhil',
    accusation: 'Nikhil is accused of eating the hostel warden’s prized tray of samosas at midnight.',
    truth: 'A stray cat slipped through the torn pantry mesh window after midnight.',
    facts: 'Samosas missing between 12–1 am. Hostel log shows Nikhil slept in wing B until 2 am. Torn window mesh found above pantry counter. Tiny crumb trail leads out the window.',
    evidence: [
      { id: 'log', title: 'Entry Log', summary: 'Nikhil signed into wing B at 10:30 pm.' },
      { id: 'mesh', title: 'Torn Mesh', summary: 'Pantry window screen was ripped outward.' },
      { id: 'crumbs', title: 'Crumb Trail', summary: 'Crumbs lead up to the windowsill, not the hall.' },
    ],
    quickByRound: [
      ['Nikhil never left wing B that night.', 'Look at the pantry window before blaming Nikhil.'],
      ['The log shows Nikhil was upstairs at 10:30 pm.', 'Nobody saw Nikhil near the kitchen.'],
      ['The torn window mesh points to an intruder.', 'A cat fits right through that tear.'],
      ['The crumb trail goes out the window, not to Nikhil’s room!', 'Human thieves don’t climb out tiny windows.'],
      ['Everything points to a stray animal—acquit Nikhil!', 'Zero evidence ties Nikhil to the samosas.'],
    ],
  },
];

const ROUND_LABELS = ['Opening', 'Evidence 1', 'Evidence 2', 'Evidence 3', 'Closing'];
const RATING_DELTA = { strong: 12, good: 6, weak: 0, irrelevant: -6, contradicts: -12 };
const EVIDENCE_BONUS = 5;
const WIN_REWARD = 120;

export function mountCourtroom(root, { onExit, onWalletChange }) {
  let caseIndex = 0;
  let state = createInitialState(CASES[0]);
  let composerHandle = null;
  let destroyed = false;

  function createInitialState(caseData) {
    return {
      phase: 'brief', // brief | trial | end
      caseData,
      round: 0, // 0..4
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
      sending: false,
      outcome: null, // 'win' | 'loss'
      endReason: '',
    };
  }

  function cleanupComposer() {
    if (composerHandle) {
      composerHandle.cleanup();
      composerHandle = null;
    }
  }

  async function submitArgument(message) {
    if (state.sending || state.phase !== 'trial') return;
    state.sending = true;
    const text = message.trim();
    const attached = state.caseData.evidence.find((e) => e.id === state.selectedEvidenceId) || null;
    render();

    const system =
      'You play Judge + Opposing Lawyer in a crisp courtroom mini game. Player defends the client. ' +
      'NEVER invent new evidence. Stick strictly to the case facts. ' +
      'Rate player argument: strong, good, weak, irrelevant, or contradicts. ' +
      'Set warning:true ONLY for abuse, threats, or total gibberish. ' +
      'Reply JSON: {"rating":"strong|good|weak|irrelevant|contradicts","judge_says":"<=15 words","warning":false,"opponent_says":"<=15 words"}';

    const ctx = `Case:${state.caseData.title}. Facts:${state.caseData.facts} Round:${ROUND_LABELS[state.round]}. Favour:${state.favour}. Cited:${attached ? `${attached.title} (${attached.summary})` : 'none'}`;

    const res = await requestGameJson({
      system,
      contextSummary: ctx,
      history: state.history.slice(-4),
      userText: attached ? `[Citing ${attached.title}] ${text}` : text,
      maxOutputTokens: 250,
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

    state.history.push({ role: 'user', content: text });
    state.history.push({ role: 'assistant', content: `Judge:${r.judge_says} Opp:${r.opponent_says}` });
    state.selectedEvidenceId = null;

    playChime(r.warning || delta < 0 ? 'bad' : delta > 0 ? 'good' : 'tap');

    // Check end conditions (code owns all win/loss rules)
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

    if (phase === 'brief') {
      root.innerHTML = `
      <div class="game-layout theme-court">
        <div class="game-stage">
          <div class="case-tabs">
            ${CASES.map(
              (c, idx) =>
                `<button type="button" class="case-tab ${idx === caseIndex ? 'is-active' : ''}" data-case="${idx}">${escapeHtml(c.title)}</button>`
            ).join('')}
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
              <span><strong>Rounds:</strong> 5 (Win at &gt;50% or early 85%)</span>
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
            <p class="tiny-hint">Tap an evidence card before sending a strong/good argument to earn a one-time +5 bonus.</p>
            <button type="button" class="btn btn-primary btn-block" id="ct-start">Begin Trial</button>
          </div>
        </div>
      </div>`;

      root.querySelectorAll('[data-case]').forEach((btn) => {
        btn.addEventListener('click', () => {
          caseIndex = Number(btn.getAttribute('data-case')) || 0;
          state = createInitialState(CASES[caseIndex]);
          render();
        });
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
      const quick = caseData.quickByRound[state.round] || [];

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
          quickReplies: quick,
          disabled: state.sending,
        })}
      </div>`;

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
            <button type="button" class="btn btn-primary" id="ct-next">Next Case</button>
          </div>
        </div>
      </div>
    </div>`;

    root.querySelector('#ct-hub')?.addEventListener('click', () => onExit?.());
    root.querySelector('#ct-next')?.addEventListener('click', () => {
      caseIndex = (caseIndex + 1) % CASES.length;
      state = createInitialState(CASES[caseIndex]);
      render();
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
