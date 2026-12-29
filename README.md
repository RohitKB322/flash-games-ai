# AI Mini Games

A mobile-friendly browser hub with three LLM-powered mini games:

- **Sketch and Sell** — draw on a 30-second pad or upload an optional photo (AI writes a detailed description), then pitch it in 3 messages.
- **Courtroom** — defend your client across 5 rounds using evidence cards to win over the judge.
- **Shark Tank** — pitch a product (with optional photo upload and AI-generated description, saved in IndexedDB) to 3 investors.

All relay configuration is integrated internally, every request is capped at a 1K-token context budget, and the start prompt asks only for an API key (stored locally in the browser).

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`.
4. Save and open the published URL.
