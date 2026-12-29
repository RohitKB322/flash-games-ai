// Hidden API relay configuration & shared game constants.
// Endpoint and model details are intentionally kept out of user-facing UI.

const RELAY_BASE = 'https://api.deeprelay.ai/v1';

export const API_CONFIG = {
  chatUrl: `${RELAY_BASE}/chat/completions`,
  model: 'deeprelay/deepseek-v4.1-flash-1214',
  // Hard budget cap per request (estimated input tokens)
  maxContextTokens: 1000,
  charsPerToken: 3.4,
  // Compact image size for fast, cheap, reliable vision calls
  maxImageSide: 512,
  jpegQuality: 0.68,
  requestTimeoutMs: 22000,
};

export const GAME_CONSTANTS = {
  startingWallet: 1000,
  maxMessageLength: 150,
  maxHistoryTurns: 4,
};

export const STORAGE_KEYS = {
  apiKey: 'mm_game_key_v1',
  wallet: 'mm_game_wallet_v1',
  stats: 'mm_game_stats_v1',
};
