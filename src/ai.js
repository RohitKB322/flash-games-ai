import { API_CONFIG } from './config.js';
import { getApiKey } from './storage.js';

export function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / API_CONFIG.charsPerToken);
}

function truncateText(text, maxChars) {
  const s = String(text || '').trim();
  if (s.length <= maxChars) return s;
  return s.slice(0, Math.max(0, maxChars - 1)).trimEnd() + '…';
}

/**
 * Strictly caps the text context sent to the LLM so total estimated tokens <= 1000.
 * Reserves `reserveOutputTokens` mentally if needed, keeping input well within budget.
 */
export function buildCappedMessages({ system, contextSummary = '', history = [], userText = '', imageDataUrl = null, maxOutputTokens = 260 }) {
  const maxPromptChars = Math.floor(
    Math.max(250, API_CONFIG.maxContextTokens - Math.min(260, maxOutputTokens * 0.6)) * API_CONFIG.charsPerToken
  );

  const sysText = truncateText(
    `${system}\nReturn ONLY valid compact JSON. No markdown fences.`,
    Math.floor(maxPromptChars * 0.44)
  );
  let remaining = maxPromptChars - sysText.length;

  const summaryBlock = contextSummary
    ? truncateText(contextSummary, Math.floor(maxPromptChars * 0.28))
    : '';
  remaining -= summaryBlock.length;

  const userBudget = Math.min(520, Math.max(160, Math.floor(remaining * 0.45)));
  const cleanUserText = truncateText(userText, userBudget);
  remaining -= cleanUserText.length;

  // Keep only the most recent history entries that fit in the remaining budget
  const keptHistory = [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const item = history[i];
    if (!item || !item.content) continue;
    const content = truncateText(item.content, 240);
    if (content.length + 12 > remaining) break;
    keptHistory.unshift({ role: item.role === 'assistant' ? 'assistant' : 'user', content });
    remaining -= content.length + 12;
  }

  const messages = [
    { role: 'system', content: summaryBlock ? `${sysText}\nState: ${summaryBlock}` : sysText },
    ...keptHistory,
  ];

  if (imageDataUrl) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: cleanUserText },
        { type: 'image_url', image_url: { url: imageDataUrl, detail: 'low' } },
      ],
    });
  } else {
    messages.push({ role: 'user', content: cleanUserText });
  }

  return messages;
}

/**
 * Strips markdown code fences and extracts the first valid JSON object.
 */
export function extractJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  // Remove markdown ```json ... ``` blocks
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    // Try extracting substring between outermost braces
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Lightweight key verification without revealing relay URLs in UI messages.
 * Returns { ok: boolean, reason?: 'auth' | 'network' | 'empty', message?: string }
 */
export async function verifyApiKey(candidateKey) {
  const key = String(candidateKey || '').trim();
  if (!key || key.length < 8) {
    return { ok: false, reason: 'empty', message: 'Please enter a valid access key.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(API_CONFIG.modelsUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.status === 401 || res.status === 403) {
      return { ok: false, reason: 'auth', message: 'That access key was rejected. Please double-check and try again.' };
    }
    if (res.ok) {
      return { ok: true };
    }
    // Non-auth HTTP error (e.g. relay doesn't expose /models) -> fall through to allow playing
    return { ok: true };
  } catch {
    clearTimeout(timer);
    // Network/CORS on models check -> let player continue; real calls will surface exact status
    return { ok: false, reason: 'network', message: 'Could not reach the service right now. You can retry or continue anyway.' };
  }
}

async function rawChatCall(messages, maxTokens = 260, temperature = 0.7) {
  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('NO_KEY');
    err.code = 'NO_KEY';
    throw err;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_CONFIG.requestTimeoutMs);

  const payload = {
    model: API_CONFIG.model,
    messages,
    max_tokens: maxTokens,
    temperature,
    response_format: { type: 'json_object' },
  };

  let res;
  try {
    res = await fetch(API_CONFIG.chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (networkErr) {
    clearTimeout(timer);
    const err = new Error(networkErr?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK');
    err.code = err.message;
    throw err;
  }
  clearTimeout(timer);

  // If response_format is rejected by a backend variant, retry once without it
  if (res.status === 400) {
    const bodyText = await res.text().catch(() => '');
    if (/response_format|json_object/i.test(bodyText)) {
      const fallbackRes = await fetch(API_CONFIG.chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: API_CONFIG.model,
          messages,
          max_tokens: maxTokens,
          temperature,
        }),
      });
      res = fallbackRes;
    } else {
      const err = new Error(`HTTP_400`);
      err.code = 'BAD_REQUEST';
      throw err;
    }
  }

  if (res.status === 401 || res.status === 403) {
    const err = new Error('AUTH');
    err.code = 'AUTH';
    throw err;
  }
  if (res.status === 429) {
    const err = new Error('RATE_LIMIT');
    err.code = 'RATE_LIMIT';
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`HTTP_${res.status}`);
    err.code = 'SERVER';
    throw err;
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  return typeof content === 'string' ? content : '';
}

/**
 * Calls the LLM, enforces strict <=1K context cap, validates JSON with `validateFn`,
 * retries once if JSON is invalid, and returns { ok, data, error }.
 */
export async function requestGameJson({
  system,
  contextSummary = '',
  history = [],
  userText = '',
  imageDataUrl = null,
  maxOutputTokens = 260,
  temperature = 0.7,
  validate,
}) {
  const messages = buildCappedMessages({
    system,
    contextSummary,
    history,
    userText,
    imageDataUrl,
    maxOutputTokens,
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const attemptMessages =
      attempt === 0
        ? messages
        : [
            ...messages,
            { role: 'user', content: 'Fix output: return ONLY a valid single JSON object matching the schema.' },
          ];
    try {
      const raw = await rawChatCall(attemptMessages, maxOutputTokens, attempt === 0 ? temperature : 0.3);
      const parsed = extractJson(raw);
      if (parsed) {
        const validated = validate ? validate(parsed) : parsed;
        if (validated) {
          return { ok: true, data: validated };
        }
      }
    } catch (err) {
      if (err.code === 'AUTH' || err.code === 'NO_KEY' || err.code === 'RATE_LIMIT') {
        return { ok: false, code: err.code, message: friendlyError(err.code) };
      }
      if (attempt === 1) {
        return { ok: false, code: err.code || 'NETWORK', message: friendlyError(err.code) };
      }
    }
  }

  return {
    ok: false,
    code: 'INVALID_JSON',
    message: 'Hmm, could you say that again? No penalty was applied.',
  };
}

function friendlyError(code) {
  switch (code) {
    case 'NO_KEY':
      return 'Please add your access key first.';
    case 'AUTH':
      return 'Access key looks invalid or expired. Tap the key icon to update it.';
    case 'RATE_LIMIT':
      return 'Too many quick requests. Wait a moment and try again.';
    case 'TIMEOUT':
      return 'That took too long. Please try again.';
    case 'NETWORK':
      return 'Connection issue. Check your internet and try again.';
    default:
      return 'Could not get a reply right now. Please try again.';
  }
}

/**
 * Resizes an uploaded image File to a compact JPEG data URL for cheap vision calls.
 */
export function resizeImageFile(file, maxSide = API_CONFIG.maxImageSide, quality = API_CONFIG.jpegQuality) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Please choose a valid image file.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the image.'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Exports a drawing canvas to a crisp, lightweight JPEG data URL.
 */
export function canvasToCompactJpeg(canvas, maxSide = 512, quality = 0.72) {
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale));
  const h = Math.max(1, Math.round(canvas.height * scale));
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvas, 0, 0, w, h);
  return out.toDataURL('image/jpeg', quality);
}

/**
 * Checks whether a canvas has any ink drawn (not blank white).
 */
export function isCanvasBlank(canvas) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let i = 0; i < data.length; i += 16) {
    // Check RGB differing noticeably from pure white
    if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) {
      return false;
    }
  }
  return true;
}
