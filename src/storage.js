import { GAME_CONSTANTS, STORAGE_KEYS } from './config.js?v=7';

const DEFAULT_STATS = {
  sketchWins: 0,
  courtWins: 0,
  sharkDeals: 0,
};

export function getApiKey() {
  try {
    return (localStorage.getItem(STORAGE_KEYS.apiKey) || '').trim();
  } catch {
    return '';
  }
}

export function setApiKey(key) {
  try {
    localStorage.setItem(STORAGE_KEYS.apiKey, String(key || '').trim());
  } catch {
    // Ignore storage quota errors
  }
}

export function clearApiKey() {
  try {
    localStorage.removeItem(STORAGE_KEYS.apiKey);
  } catch {
    // Ignore
  }
}

export function getWallet() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.wallet);
    if (raw === null) return GAME_CONSTANTS.startingWallet;
    const val = Number(raw);
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : GAME_CONSTANTS.startingWallet;
  } catch {
    return GAME_CONSTANTS.startingWallet;
  }
}

export function setWallet(amount) {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  try {
    localStorage.setItem(STORAGE_KEYS.wallet, String(safe));
  } catch {
    // Ignore
  }
  return safe;
}

export function addToWallet(delta) {
  return setWallet(getWallet() + Math.round(Number(delta) || 0));
}

export function getStats() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.stats) || '{}');
    return {
      sketchWins: Number(parsed.sketchWins) || 0,
      courtWins: Number(parsed.courtWins) || 0,
      sharkDeals: Number(parsed.sharkDeals) || 0,
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function bumpStat(field) {
  const stats = getStats();
  if (field in stats) {
    stats[field] += 1;
    try {
      localStorage.setItem(STORAGE_KEYS.stats, JSON.stringify(stats));
    } catch {
      // Ignore
    }
  }
  return stats;
}

// IndexedDB for saving Shark Tank product card + shrunk image
const DB_NAME = 'ai_mini_games_db';
const DB_VERSION = 1;
const STORE_NAME = 'products';
const SHARK_CARD_ID = 'latest_shark_product';

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open DB'));
  });
}

export async function saveSharkProduct(card) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ ...card, id: SHARK_CARD_ID, updatedAt: Date.now() });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

export async function loadSharkProduct() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SHARK_CARD_ID);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}
