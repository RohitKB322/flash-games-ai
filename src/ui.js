import { GAME_CONSTANTS } from './config.js?v=8';
import { isSpeechSupported, startDictation } from './speech.js?v=8';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function formatRupees(amount) {
  return `₹${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;
}

export function ratingMeta(rating) {
  switch (rating) {
    case 'great':
    case 'strong':
      return { label: rating === 'great' ? 'Great!' : 'Strong!', cls: 'badge-great' };
    case 'good':
      return { label: 'Good', cls: 'badge-good' };
    case 'weak':
      return { label: 'Weak', cls: 'badge-weak' };
    case 'irrelevant':
      return { label: 'Off-topic', cls: 'badge-bad' };
    case 'bad':
    case 'contradicts':
      return { label: rating === 'bad' ? 'Miss' : 'Contradicts', cls: 'badge-bad' };
    default:
      return { label: '', cls: '' };
  }
}

let toastTimer = null;
export function showToast(message, type = 'info') {
  let el = document.getElementById('app-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'app-toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.className = `toast toast-${type} is-visible`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-visible');
  }, 2600);
}

// Tiny gentle Web Audio chime feedback (zero external assets)
let audioCtx = null;
export function playChime(kind = 'tap') {
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    if (kind === 'win') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      osc.frequency.setValueAtTime(783.99, now + 0.16);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.start(now);
      osc.stop(now + 0.38);
    } else if (kind === 'good') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(660, now + 0.06);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (kind === 'bad') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.setValueAtTime(175, now + 0.09);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.24);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  } catch {
    // Ignore audio errors
  }
}

export function renderChatHistoryHtml(entries = [], { id = 'chat-log' } = {}) {
  if (!entries.length) return '';
  return `
  <div class="chat-history" id="${escapeHtml(id)}" aria-label="Conversation history">
    ${entries
      .map((entry) => {
        const isUser = entry.role === 'user';
        const rm = entry.rating ? ratingMeta(entry.rating) : { label: '', cls: '' };
        const toneCls = entry.tone ? `chat-tone-${entry.tone}` : '';
        return `
        <div class="chat-msg ${isUser ? 'chat-msg-user' : 'chat-msg-ai'} ${toneCls}">
          <div class="chat-meta">
            <span class="chat-speaker">${escapeHtml(entry.speaker || (isUser ? 'You' : 'Reply'))}</span>
            ${entry.tag ? `<span class="chat-tag">${escapeHtml(entry.tag)}</span>` : ''}
            ${rm.label ? `<span class="rating-badge badge-xs ${rm.cls}">${rm.label}</span>` : ''}
          </div>
          <div class="chat-text">${escapeHtml(entry.text)}</div>
        </div>`;
      })
      .join('')}
  </div>`;
}

export function scrollChatToBottom(container, id = 'chat-log') {
  const el = container.querySelector(`#${id}`);
  if (el) el.scrollTop = el.scrollHeight;
}

export function renderComposerHtml({ placeholder = 'Type your reply…', disabled = false, idPrefix = 'cmp' } = {}) {
  const micSupported = isSpeechSupported();
  return `
  <div class="composer">
    <form class="composer-row" id="${idPrefix}-form" autocomplete="off">
      <div class="composer-input-wrap">
        <input
          type="text"
          id="${idPrefix}-input"
          class="composer-input"
          maxlength="${GAME_CONSTANTS.maxMessageLength}"
          placeholder="${escapeHtml(placeholder)}"
          ${disabled ? 'disabled' : ''}
        />
        <span class="char-count" id="${idPrefix}-count">0/${GAME_CONSTANTS.maxMessageLength}</span>
      </div>
      ${micSupported
        ? `<button type="button" class="icon-btn mic-btn" id="${idPrefix}-mic" aria-label="Voice input" ${disabled ? 'disabled' : ''}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
          </button>`
        : ''}
      <button type="submit" class="send-btn" id="${idPrefix}-send" ${disabled ? 'disabled' : ''}>Send</button>
    </form>
  </div>`;
}

export function bindComposer(container, { idPrefix = 'cmp', onSubmit, onDraftChange } = {}) {
  const form = container.querySelector(`#${idPrefix}-form`);
  const input = container.querySelector(`#${idPrefix}-input`);
  const count = container.querySelector(`#${idPrefix}-count`);
  const micBtn = container.querySelector(`#${idPrefix}-mic`);
  let activeRec = null;

  const syncCount = () => {
    if (count && input) count.textContent = `${input.value.length}/${GAME_CONSTANTS.maxMessageLength}`;
    onDraftChange?.(input?.value || '');
  };

  if (input) {
    input.addEventListener('input', syncCount);
    syncCount();
  }

  if (micBtn && input) {
    micBtn.addEventListener('click', () => {
      if (activeRec) {
        activeRec.stop();
        activeRec = null;
        return;
      }
      activeRec = startDictation({
        onStateChange: (listening) => micBtn.classList.toggle('is-listening', listening),
        onResult: (text) => {
          input.value = text.slice(0, GAME_CONSTANTS.maxMessageLength);
          syncCount();
        },
        onError: (msg) => showToast(msg, 'warn'),
      });
    });
  }

  if (form && input) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val || input.disabled) return;
      onSubmit?.(val);
    });
  }

  return {
    focus: () => input?.focus(),
    cleanup: () => {
      if (activeRec) {
        try {
          activeRec.stop();
        } catch {
          // Ignore
        }
      }
    },
  };
}
