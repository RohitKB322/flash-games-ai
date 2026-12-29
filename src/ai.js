import { API_CONFIG } from './config.js?v=6';
import { getApiKey } from './storage.js?v=6';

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
 * Strictly caps text context sent to the model so estimated input tokens <= 1000.
 * Reserves tight room for system + compact state/image description so chat history gets maximum space.
 */
export function buildCappedMessages({
  system,
  contextSummary = '',
  history = [],
  userText = '',
  imageDataUrl = null,
}) {
  const maxPromptChars = Math.floor(API_CONFIG.maxContextTokens * API_CONFIG.charsPerToken);

  const sysText = truncateText(
    `${system}\nOutput ONLY valid compact JSON. No markdown.`,
    Math.floor(maxPromptChars * 0.30)
  );
  let remaining = maxPromptChars - sysText.length;

  // Keeps state + image description comfortably under 500 tokens (~750 chars max)
  const summaryBlock = contextSummary
    ? truncateText(contextSummary, Math.min(1100, Math.floor(maxPromptChars * 0.28)))
    : '';
  remaining -= summaryBlock.length;

  const userBudget = Math.min(360, Math.max(140, Math.floor(remaining * 0.24)));
  const cleanUserText = truncateText(userText, userBudget);
  remaining -= cleanUserText.length;

  // Allocate the remaining budget generously to recent chat history
  const keptHistory = [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const item = history[i];
    if (!item || !item.content) continue;
    const content = truncateText(item.content, 260);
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
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ],
    });
  } else {
    messages.push({ role: 'user', content: cleanUserText });
  }

  return messages;
}

/**
 * Strips markdown fences and extracts the first valid JSON object.
 */
export function extractJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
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

function readMessageContent(data) {
  const msg = data?.choices?.[0]?.message;
  if (!msg) return '';
  if (typeof msg.content === 'string') return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('');
  }
  return '';
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fast authenticated key verification (uses a tiny non-reasoning ping).
 */
export async function verifyApiKey(candidateKey) {
  const key = String(candidateKey || '').trim();
  if (!key || key.length < 8) {
    return { ok: false, reason: 'empty', message: 'Please enter a valid access key.' };
  }

  try {
    const res = await fetchWithTimeout(
      API_CONFIG.chatUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: API_CONFIG.model,
          messages: [{ role: 'user', content: 'ok' }],
          max_tokens: 4,
          reasoning_effort: 'none',
        }),
      },
      12000
    );

    if (res.status === 401 || res.status === 403) {
      return { ok: false, reason: 'auth', message: 'That access key was rejected. Please double-check and try again.' };
    }
    if (res.status === 402) {
      return { ok: false, reason: 'auth', message: 'This access key has no active credits or quota.' };
    }
    if (res.status === 429) {
      // Key is valid, just rate-limited right now
      return { ok: true };
    }
    if (res.ok || res.status === 400) {
      // 200 OK or parameter mismatch (key still authenticated fine)
      return { ok: true };
    }
    return { ok: false, reason: 'network', message: 'Service is busy right now. Try again or continue.' };
  } catch {
    return { ok: false, reason: 'network', message: 'Could not reach the service right now. You can retry or continue anyway.' };
  }
}

async function rawChatCall(messages, maxTokens = 320, temperature = 0.7) {
  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('NO_KEY');
    err.code = 'NO_KEY';
    throw err;
  }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };

  // Disable hidden thinking tokens (`reasoning_effort: 'none'`) for instant, cheap replies.
  const payload = {
    model: API_CONFIG.model,
    messages,
    max_tokens: maxTokens,
    temperature,
    reasoning_effort: 'none',
    response_format: { type: 'json_object' },
  };

  let res;
  try {
    res = await fetchWithTimeout(
      API_CONFIG.chatUrl,
      { method: 'POST', headers, body: JSON.stringify(payload) },
      API_CONFIG.requestTimeoutMs
    );
  } catch (networkErr) {
    const err = new Error(networkErr?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK');
    err.code = err.message;
    throw err;
  }

  // If a backend variant rejects an optional param (reasoning_effort / response_format), strip it and retry once.
  if (res.status === 400) {
    const bodyText = await res.text().catch(() => '');
    const cleanedPayload = { ...payload };
    let changed = false;
    if (/reasoning_effort/i.test(bodyText)) {
      delete cleanedPayload.reasoning_effort;
      cleanedPayload.max_tokens = Math.max(maxTokens, 500);
      changed = true;
    }
    if (/response_format|json_object/i.test(bodyText)) {
      delete cleanedPayload.response_format;
      changed = true;
    }
    if (changed) {
      try {
        res = await fetchWithTimeout(
          API_CONFIG.chatUrl,
          { method: 'POST', headers, body: JSON.stringify(cleanedPayload) },
          API_CONFIG.requestTimeoutMs
        );
      } catch (networkErr) {
        const err = new Error(networkErr?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK');
        err.code = err.message;
        throw err;
      }
    } else {
      const err = new Error('BAD_REQUEST');
      err.code = 'BAD_REQUEST';
      err.detail = extractErrorDetail(bodyText);
      throw err;
    }
  }

  if (res.status === 401 || res.status === 403) {
    const err = new Error('AUTH');
    err.code = 'AUTH';
    throw err;
  }
  if (res.status === 402) {
    const err = new Error('QUOTA');
    err.code = 'QUOTA';
    throw err;
  }
  if (res.status === 429) {
    const err = new Error('RATE_LIMIT');
    err.code = 'RATE_LIMIT';
    throw err;
  }
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`HTTP_${res.status}`);
    err.code = 'SERVER';
    err.detail = extractErrorDetail(bodyText);
    throw err;
  }

  const data = await res.json();
  return readMessageContent(data);
}

function extractErrorDetail(rawText) {
  if (!rawText) return '';
  try {
    const parsed = JSON.parse(rawText);
    const msg = parsed?.error?.message || parsed?.message || '';
    // Never leak URLs or internal model names into user-facing text
    if (!msg || /https?:\/\/|deeprelay|deepseek/i.test(msg)) return '';
    return String(msg).slice(0, 90);
  } catch {
    return '';
  }
}

/**
 * Calls the LLM with strict <=1K context cap, fast non-reasoning output,
 * JSON validation, and 1 clean retry on malformed JSON.
 */
export async function requestGameJson({
  system,
  contextSummary = '',
  history = [],
  userText = '',
  imageDataUrl = null,
  maxOutputTokens = 320,
  temperature = 0.7,
  validate,
}) {
  const messages = buildCappedMessages({
    system,
    contextSummary,
    history,
    userText,
    imageDataUrl,
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const attemptMessages =
      attempt === 0
        ? messages
        : [
            ...messages,
            { role: 'user', content: 'Return ONLY a single valid JSON object matching the schema.' },
          ];
    try {
      const raw = await rawChatCall(attemptMessages, maxOutputTokens, attempt === 0 ? temperature : 0.25);
      const parsed = extractJson(raw);
      if (parsed) {
        const validated = validate ? validate(parsed) : parsed;
        if (validated) {
          return { ok: true, data: validated };
        }
      }
    } catch (err) {
      if (['AUTH', 'NO_KEY', 'QUOTA', 'RATE_LIMIT', 'BAD_REQUEST'].includes(err.code)) {
        return { ok: false, code: err.code, message: err.detail || friendlyError(err.code) };
      }
      if (attempt === 1) {
        return { ok: false, code: err.code || 'NETWORK', message: err.detail || friendlyError(err.code) };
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
    case 'QUOTA':
      return 'No remaining credits or quota on this key.';
    case 'RATE_LIMIT':
      return 'Too many quick requests. Wait a moment and try again.';
    case 'TIMEOUT':
      return 'Response timed out. Please try again.';
    case 'NETWORK':
      return 'Connection issue. Check your internet and try again.';
    case 'BAD_REQUEST':
      return 'Could not process that request. Try a smaller photo or shorter text.';
    default:
      return 'Could not get a reply right now. Please try again.';
  }
}

/**
 * Resizes an uploaded image File to a compact JPEG data URL for fast vision calls.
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
export function canvasToCompactJpeg(canvas, maxSide = 480, quality = 0.7) {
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
    if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) {
      return false;
    }
  }
  return true;
}
