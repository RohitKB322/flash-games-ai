// Game proxy endpoint & shared constants.
// API keys and upstream model configuration live strictly on the server proxy.

export const API_CONFIG = {
  chatUrl: 'https://quiet-violet-5736flash-games-proxy.rkbhogale18.workers.dev/',
  maxContextTokens: 1000,
  charsPerToken: 3.4,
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
  wallet: 'mm_game_wallet_v1',
  stats: 'mm_game_stats_v1',
};
