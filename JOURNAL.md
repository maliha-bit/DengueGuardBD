# Project Journal

Draft from git history; edited by the team.

This table is generated from `git log --all` (commit dates and authors), grouped by day and
described in plain words. Days with no recorded commits are marked missing rather than guessed.

| Date       | Member          | What was done |
| ---------- | --------------- | -------------- |
| 2026-11-15 | Safin Siddiqua  | Added the initial dengue dataset and ran exploratory data analysis (EDA) on it. |
| 2026-11-16 | Safin Siddiqua  | Updated the dataset. |
| 2026-11-16 | Maliha Rahman   | Set up the frontend project scaffold and UI kit (Phase 1); built the citizen dashboard and full app shell (Phase 2); added design reference docs and excluded the SRS PDF from version control; built the dengue risk map page (Phase 5). |
| 2026-11-17 | Maliha Rahman   | Built hospital search and appointment booking (Phase 6); set up GitHub Pages deployment; removed `CLAUDE.md` from version control and fixed the `.gitignore` rule for it. |
| 2026-11-18 | — | *Missing — no commits recorded.* |
| 2026-11-19 | — | *Missing — no commits recorded.* |
| 2026-11-20 | — | *Missing — no commits recorded.* |
| 2026-11-21 | Maliha Rahman   | Built triage, home care guide, fever log and emergency features (Phase 7); chatbot UI (Phase 8); donor, lab and breeding-site report features (Phase 9); staff portal pages (Phase 10); added Playwright end-to-end tests for desktop and mobile. |
| 2026-11-22 | Maliha Rahman   | Scaffolded the FastAPI backend (Phase B1) and added most of its database models/schemas — users, divisions/districts, forecasts, hospitals/doctors/slots/appointments, labs, donors, breeding reports/prevention tasks, triage/fever logs, chatbot (Phase B2); fixed an async test DB fixture, asyncpg timeout limits and a dependency pin; moved the GitHub Pages base path and polished frontend features across Phases 7–11. |
| 2026-11-23 | Maliha Rahman   | Added notification and audit-log models and schemas to the backend (Phase B2). |
| 2026-11-24 | — | *Missing — no commits recorded.* |
| 2026-11-25 | — | *Missing — no commits recorded.* |
| 2026-11-26 | — | *Missing — no commits recorded.* |
| 2026-11-27 | — | *Missing — no commits recorded.* |
| 2026-11-28 | — | *Missing — no commits recorded.* |
| 2026-11-29 | — | *Missing — no commits recorded.* |
| 2026-11-30 | — | *Missing — no commits recorded.* |
| 2026-12-01 | Maliha Rahman   | Renamed DengueGuard BD to MosquitoCare BD everywhere users can see it, and extended the platform from dengue-only to three diseases (dengue, chikungunya, malaria) across the symptom checker, home care guide, fever log, risk map/dashboard, chatbot and lab test codes (Upgrade Day 1); built the personal health record upgrade — blood-group/disease profile, lab report upload (JPG/PNG/PDF ≤10MB, content-sniffed), hand-entered report values grouped by blood/liver/kidney, per-test trend computation, and owner-only signed download links (Upgrade Day 2). |
| 2026-12-02 | Maliha Rahman   | Added in-browser OCR/PDF scanning to prefill the report-values form, rule-based bilingual lab report explanations with danger-threshold checks, a chatbot "explain my latest report" feature, and per-test trend charts grouped by organ system (Upgrade Day 3). |
| 2026-12-02 | Maliha Rahman (maliha-bit) | Hardened the backend for deployment: bounded the async DB engine's connection pool and enabled pool pre-ping for the Render/Neon free tier, made the app fail fast on missing required environment variables, guaranteed the GitHub Pages origin is always allowed by CORS, added a `render.yaml` Blueprint for the FastAPI backend, wired CI to read mock-mode/API-URL from repository variables, and documented the Render/Neon deployment steps in the README. |
| 2026-12-03 | — | *Missing — no commits recorded.* |
| 2026-12-04 | — | *Missing — no commits recorded.* |
| 2026-12-05 | — | *Missing — no commits recorded.* |
| 2026-12-06 | — | *Missing — no commits recorded.* |
| 2026-12-07 | Maliha Rahman   | Final QA pass on the live site and backend: fixed dashboard cards that could get stuck on loading skeletons forever; added a stale-forecast freshness label plus an automatic startup/24h forecast-refresh scheduler bounded to one model load at a time for the 512 MB free tier; added a staff/admin portal link reachable from the citizen menu and on login; renamed the dashboard heading to "Mosquito Disease Risk Overview"; locked the test suite down to always run against a separate `TEST_DATABASE_URL`, refusing to fall back to the production database; made the demo-account password and whether demo accounts are seeded at all configurable by environment variable; and added automated coverage for SRS test cases TC20, TC21 and TC25. |
| 2026-12-07 | Safin Siddiqua  | Revised Safin Siddiqua's contributions in the README. |
