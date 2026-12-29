// Hidden API relay configuration & shared game constants.
// Endpoint and model details are intentionally kept out of user-facing UI.

const RELAY_BASE = 'https://api.deeprelay.ai/v1';

export const API_CONFIG = {
  chatUrl: `${RELAY_BASE}/chat/completions`,
  modelsUrl: `${RELAY_BASE}/models`,
  model: 'deeprelay/deepseek-v4.1-flash',
  // Hard budget cap per request (estimated tokens, excluding image patch overhead)
  maxContextTokens: 1000,
  // Conservative chars-per-token factor for strict capping
  charsPerToken: 3.4,
  maxImageSide: 640,
  jpegQuality: 0.72,
  requestTimeoutMs: 28000,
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
