StudyAI — High Demand Fix
========================
This is an update patch for the existing StudyAI Vercel project, not a complete
website replacement. Keep all other existing files (manifest.json, sw.js,
about.html, contact.html, privacy.html, terms.html, icons, etc.).

1. Extract this ZIP.
2. In the existing GitHub repository, replace the root index.html and
   vercel.json, and replace api/generate.js inside the api folder.
3. Commit the changes. Let Vercel deploy the new commit (or redeploy manually).
4. Keep GEMINI_API_KEY in Vercel environment variables; never place it in HTML.
5. Open the deployed website, hard-refresh (Ctrl+F5), and test with one photo
   or some text first, then a multi-page PDF. If a PWA serves an old copy,
   close/reopen it or clear the old site's cache and reload.

Changes:
- Uses the two models specified by the supplied handoff, prioritizing Flash-Lite.
- Automatically switches models, retries transient failures with increasing delays,
  and splits failed two-page batches into single pages.
- Shows clear waiting messages and retains completed pages in memory, allowing
  a retry without uploading again (while the same page remains open).
- Handles usage limits separately. If both models are unavailable, it cannot
  manufacture a valid AI response, and asks the user to try later.

Tests (optional, local, Node 22+): node tests/retry.test.mjs
These use mocked API responses; no real Google API key is required.
Live API and Vercel deployment were not tested because credentials and repository
access were not provided.
