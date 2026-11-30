# Phase B10: Frontend ↔ Real Backend Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the frontend to the real FastAPI backend for every endpoint that actually exists there (auth, profile, hospitals, doctor slots, fever log, checklist, triage, forecasts), build real Login/Register UI, and leave every endpoint with no backend route (donors, labs, chat, notifications, breeding-reports, citizen appointment booking, bed/case/driver/tip aggregates, notification prefs, password change, alert subscription) permanently pointed at the mock layer — regardless of `VITE_USE_MOCK` — until a later backend phase adds them.

**Architecture:** Keep the existing `USE_MOCK ? mock.x() : http(...)` ternary pattern in `src/api/client.ts`/`staffClient.ts`. For routes that exist on the backend, the real branch calls the FastAPI endpoint (through small response adapters where shapes differ) instead of the mock. For routes with no backend implementation, both branches resolve to the same mock call unconditionally (`USE_MOCK` is ignored for that one function) so GitHub Pages (always mock) and a real backend session behave identically for those features. Auth moves from a `localStorage` boolean to a real JWT Bearer token stored via a small `tokenStore` module, attached by `http()`/`send()`, with a 401 anywhere triggering a single logout path.

**Tech Stack:** No new libraries. Uses the stack already in `package.json`: React 18 + Vite + TS strict, TanStack Query v5, react-hook-form + zod, i18next, lucide-react, Vitest + RTL.

**Spec:** The pasted Phase B10 brief (frontend ↔ backend integration) plus the mapping table produced by reading all 15 backend routers/schemas and `src/api/client.ts`, `src/api/staffClient.ts`, `src/api/queries.ts`, `src/api/types.ts` in this conversation. Scope decisions already confirmed with the user:
1. Wire what exists on the backend; keep everything else hard-pointed at mock (not gated by `VITE_USE_MOCK`).
2. Keep the existing `VITE_API_URL` env var (default `/api`); change its real-mode default to `http://localhost:8000/api/v1` instead of adding a new `VITE_API_BASE_URL`.
3. Build real Login/Register pages now (not just token plumbing).

## Global Constraints

- Stack is fixed: React 18 + Vite + TS (strict), Tailwind, React Router v6, TanStack Query v5, i18next/react-i18next, react-hook-form + zod, lucide-react. No new dependencies without asking first.
- Every user-facing string goes through i18next (`src/locales/en.json`, `src/locales/bn.json`) — no hardcoded text.
- Every data screen needs loading (skeleton), empty, and error (with Retry) states.
- WCAG 2.1 AA; touch targets ≥ 44×44px; visible focus ring.
- Backend JSON is already camelCase (`CamelModel` with `alias_generator=to_camel`) — no casing adapters needed, only structural ones (nesting, missing fields, extra fields).
- Backend auth is Bearer JWT (`Authorization: Bearer <token>`), not cookies.
- Never commit `backend/.env`, `ml/.env`, `.claude/`, `.superpowers/`. Never print `DATABASE_URL`.
- Commit messages must not contain `Co-Authored-By`, `Claude-Session`, or "Generated with Claude Code" lines. Commit in small steps (one per task below). Do not push unless asked.
- Each task ends green on `npm run lint`, `npm run test -- --run` for the files it touches; the final task runs the full suite plus `npm run build` and backend `pytest --timeout=60`.
- The demo-role switcher (`api.setDemoRole`) must keep rejecting outside mock mode — do not change that guard.
- Do not modify backend code in this phase (no router is "clearly wrong," only "not yet built" — out of scope per the confirmed decision). If a true backend bug is found during implementation, stop and tell the user instead of fixing it silently.

## Review Focus

- A 401 from any authenticated call (e.g. saving a fever-log entry mid-session after the token expires) must log the user out and land them back on the existing `RequireLogin`/empty-state UI, not an unhandled promise rejection or a retry loop.
- Every one of the ~50 existing test files that exercise mock mode (`VITE_USE_MOCK` effectively `true` in tests) must keep passing unchanged — real-mode code paths must be unreachable when mocked.
- Login/Register forms must turn backend 401 (wrong credentials) and 409 (duplicate email) into inline, localized error messages, not a raw thrown `ApiError` — and must be fully keyboard operable.
- The hospitals adapter must not crash when a `HospitalListItem.beds` is `null` (no bed record yet) — it must render as an empty/stale bed state, not throw.
- Triage's "last result" stays mocked while "save result" goes to the real backend; a user who just finished the checker must still see their result immediately via the optimistic cache set, even though a page reload re-fetches the (unrelated, mocked) "last result" history. This divergence must be called out with a code comment where the two are wired, not hidden.

---

### Task 1: Token store + authenticated fetch core

**Files:**
- Create: `src/api/tokenStore.ts`
- Create: `src/api/tokenStore.test.ts`
- Modify: `src/api/client.ts` (`BASE_URL`, `http`, `send`)
- Create: `src/api/client.test.ts`

**Interfaces:**
- Produces (used by every later task): `getAccessToken(): string | null`, `getRefreshToken(): string | null`, `setTokens(tokens: { accessToken: string; refreshToken: string }): void`, `clearTokens(): void`, `onUnauthorized(handler: () => void): () => void` (subscribe, returns unsubscribe).
- Consumes: nothing new (plain `localStorage`, matching the pattern already used in `src/app/SessionProvider.tsx`).

- [ ] **Step 1: Write failing tests for `tokenStore`**

```ts
// src/api/tokenStore.test.ts
it('stores and returns tokens', () => {
  setTokens({ accessToken: 'a', refreshToken: 'r' });
  expect(getAccessToken()).toBe('a');
  expect(getRefreshToken()).toBe('r');
});
it('clears tokens', () => {
  setTokens({ accessToken: 'a', refreshToken: 'r' });
  clearTokens();
  expect(getAccessToken()).toBeNull();
});
it('notifies subscribers once per unauthorized call, and stops after unsubscribe', () => {
  const handler = vi.fn();
  const unsubscribe = onUnauthorized(handler);
  notifyUnauthorized();
  unsubscribe();
  notifyUnauthorized();
  expect(handler).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 2: Run `npx vitest run src/api/tokenStore.test.ts` — expect FAIL (module not found)**

- [ ] **Step 3: Implement `src/api/tokenStore.ts`**

`localStorage` keys `dg.accessToken` / `dg.refreshToken`. `notifyUnauthorized()` is exported alongside the four interface functions above (client.ts calls it; `SessionProvider` subscribes to `onUnauthorized`). Wrap `localStorage` calls in try/catch like `SessionProvider.tsx` already does.

- [ ] **Step 4: Run tests — expect PASS**

- [ ] **Step 5: Write failing tests for the `client.ts` auth/401 behavior**

```ts
// src/api/client.test.ts — stub global fetch, set import.meta.env via vi.stubEnv
it('attaches the Authorization header when a token is present', async () => {
  setTokens({ accessToken: 'tok123', refreshToken: 'r' });
  const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse({}));
  await http('/whatever');
  expect(fetchSpy.mock.calls[0]![1]?.headers).toMatchObject({ Authorization: 'Bearer tok123' });
});
it('clears tokens and notifies unauthorized handlers on a 401', async () => {
  setTokens({ accessToken: 'tok123', refreshToken: 'r' });
  vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 401 }));
  const handler = vi.fn();
  onUnauthorized(handler);
  await expect(http('/whatever')).rejects.toBeInstanceOf(ApiError);
  expect(getAccessToken()).toBeNull();
  expect(handler).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 6: Run the new `client.test.ts` — expect FAIL**

- [ ] **Step 7: Implement in `src/api/client.ts`**

Change `BASE_URL` default from `/api` to `http://localhost:8000/api/v1` (still overridable by `VITE_API_URL`; GitHub Pages' `.env.production` keeps `VITE_USE_MOCK=true` so `BASE_URL` is never reached there). In both `http()` and `send()`: build headers with `Authorization: Bearer ${getAccessToken()}` when a token exists; on a `401` response, call `clearTokens()` and `notifyUnauthorized()` before throwing the existing `ApiError`. Drop `credentials: 'include'` (backend uses Bearer, not cookies).

- [ ] **Step 8: Run both test files — expect PASS**

- [ ] **Step 9: Commit**

```bash
git add src/api/tokenStore.ts src/api/tokenStore.test.ts src/api/client.ts src/api/client.test.ts
git commit -m "frontend: add JWT token store and wire it into the API client"
```

---

### Task 2: Real + mock auth endpoints (login, register, refresh, logout)

**Files:**
- Modify: `src/api/client.ts` (add `api.login`, `api.register`, `api.logout`)
- Modify: `src/api/mock/handlers.ts` (add matching mock implementations)
- Modify: `src/api/types.ts` (add `LoginInput`, `RegisterInput`)
- Test: `src/api/mock/handlers.test.ts` (new, or extend an existing mock test file if one already covers session-like calls)

**Interfaces:**
- Consumes: `setTokens`, `clearTokens` from Task 1's `tokenStore.ts`.
- Produces (used by Task 3): `api.login(input: LoginInput): Promise<User>`, `api.register(input: RegisterInput): Promise<User>`, `api.logout(): Promise<void>`. `login`/`register` resolve with the signed-in `User` and leave tokens stored as a side effect (so callers don't have to juggle tokens themselves).

```ts
export interface LoginInput { email: string; password: string }
export interface RegisterInput {
  name: string; email: string; password: string; phone?: string;
  divisionId: DivisionId; districtId: string; language: 'en' | 'bn';
}
```

- [ ] **Step 1: Write a failing mock test**

```ts
it('login signs the demo citizen in and returns a user, in mock mode', async () => {
  const user = await mockApi.login({ email: 'anyone@example.com', password: 'whatever' });
  expect(user.role).toBe('citizen');
});
it('register signs the new (demo) citizen in and returns a user, in mock mode', async () => {
  const user = await mockApi.register({ name: 'Rafi', email: 'r@example.com', password: 'longenough', divisionId: 'dhaka', districtId: 'dhaka-metro', language: 'en' });
  expect(user.role).toBe('citizen');
});
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement**

In `src/api/mock/handlers.ts`: `login`/`register` ignore the credentials (mock has no real accounts) and reuse the existing demo-citizen sign-in path (same user `setDemoRole('citizen')` already returns), since mock mode has no concept of distinct accounts beyond the seeded demo roster — this mirrors the existing "Log in (demo)" button behavior. In `src/api/client.ts`: real branch — `login` posts `{email, password}` to `/auth/login` (`TokenPair`), calls `setTokens`, then calls the real `getCurrentUser()` to resolve the `User`; `register` posts the mapped `RegisterRequest` shape (`nameEn`/`nameBn` both set to `input.name`, `email`, `password`, `phone`, `role: 'citizen'`, `divisionId`, `districtId`, `language`) to `/auth/register`, then calls `login` with the same credentials to obtain tokens (register itself returns no token pair per `backend/app/routers/auth.py`); `logout` posts `{refreshToken: getRefreshToken()}` to `/auth/logout` (best-effort — swallow errors) then calls `clearTokens()`.

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add src/api/client.ts src/api/mock/handlers.ts src/api/types.ts src/api/mock/handlers.test.ts
git commit -m "frontend: add login, register and logout to the API client"
```

---

### Task 3: Session rework (real user + token, mock mode unchanged)

**Files:**
- Modify: `src/app/session.ts`
- Modify: `src/app/SessionProvider.tsx`
- Test: `src/app/SessionProvider.test.tsx` (new)

**Interfaces:**
- Consumes: `api.login`, `api.register`, `api.logout` (Task 2); `onUnauthorized`, `clearTokens`, `getAccessToken` (Task 1); `USE_MOCK` (`src/api/client.ts`).
- Produces (used by Tasks 4–6 and every existing consumer of `useSession`): extend `SessionValue` with `loginWithCredentials(input: LoginInput): Promise<void>`, `registerAccount(input: RegisterInput): Promise<void>`. Keep `isLoggedIn: boolean`, `signIn: () => void`, `signOut: () => void` with their existing meaning in mock mode so none of the ~50 files already calling `useSession()` need to change.

- [ ] **Step 1: Write failing tests**

```tsx
// src/app/SessionProvider.test.tsx
it('mock mode: signIn/signOut behave exactly as before', async () => { /* mirrors existing RequireLogin usage */ });
it('real mode: a 401 from the API client logs the session out', async () => {
  // render with USE_MOCK stubbed false, call notifyUnauthorized(), assert isLoggedIn becomes false
});
it('real mode: loginWithCredentials stores the returned user and flips isLoggedIn', async () => {
  vi.spyOn(api, 'login').mockResolvedValue(demoUser);
  // call loginWithCredentials from a test consumer, assert isLoggedIn/user
});
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement**

`session.ts`: widen `SessionValue` with the two new async methods and a `user: User | null` field. `SessionProvider.tsx`: when `USE_MOCK`, keep today's `localStorage('dg.session')` boolean logic verbatim (so `signIn`/`signOut` are synchronous exactly as now). When `!USE_MOCK`: derive `isLoggedIn` from `getAccessToken() !== null`; `signIn()` becomes a no-op placeholder (real sign-in needs credentials — Task 4's `RequireLogin` change routes to `/login` instead of calling it); `signOut()` calls `api.logout()` (fire-and-forget) then `clearTokens()` and clears local state; `loginWithCredentials`/`registerAccount` call the matching `api.*`, then set local state from the resolved `User`. On mount, subscribe once via `onUnauthorized(() => signOut())`, unsubscribe on cleanup.

- [ ] **Step 4: Run — expect PASS; also run the full existing suite once (`npm run test -- --run`) to confirm no regression in the ~50 files using `useSession`**

- [ ] **Step 5: Commit**

```bash
git add src/app/session.ts src/app/SessionProvider.tsx src/app/SessionProvider.test.tsx
git commit -m "frontend: extend the session provider with real login/register/logout"
```

---

### Task 4: Login & Register pages

**Files:**
- Create: `src/features/auth/LoginPage.tsx`
- Create: `src/features/auth/RegisterPage.tsx`
- Create: `src/features/auth/LoginPage.test.tsx`
- Create: `src/features/auth/RegisterPage.test.tsx`
- Modify: `src/app/routes.tsx` (register the two public routes)
- Modify: `src/app/RequireLogin.tsx` (demo button → link to `/login` when `!USE_MOCK`)
- Modify: `src/locales/en.json`, `src/locales/bn.json` (new `auth.*` keys)

**Interfaces:**
- Consumes: `useSession().loginWithCredentials`/`registerAccount` (Task 3); `Button`, `Card`, `Input`, `Select` from `components/ui`; existing `isValidBdMobile`/`normalizePhone` from `@/features/donors/donorUtils` for the phone field (reuse, don't duplicate); `useDivisions` for division/district selects (same pattern as `ProfilePage.tsx`'s `AccountCard`).
- Produces: routes `/login`, `/register` (public, per CLAUDE.md's public-route list — login/register themselves must stay reachable while logged out).

- [ ] **Step 1: Write failing tests**

```tsx
// LoginPage.test.tsx
it('shows an inline error on wrong credentials (401)', async () => {
  vi.spyOn(api, 'login').mockRejectedValue(new ApiError('Unauthorized', 401));
  renderApp('/login');
  await userEvent.type(screen.getByLabelText(t('auth.login.email')), 'a@b.com');
  await userEvent.type(screen.getByLabelText(t('auth.login.password')), 'wrongpass');
  await userEvent.click(screen.getByRole('button', { name: t('auth.login.submit') }));
  expect(await screen.findByText(t('auth.login.invalidCredentials'))).toBeInTheDocument();
});
it('navigates to the app on success', async () => { /* mock login resolves, assert redirect */ });
```

```tsx
// RegisterPage.test.tsx
it('shows an inline error on duplicate email (409)', async () => {
  vi.spyOn(api, 'register').mockRejectedValue(new ApiError('Conflict', 409));
  // fill form, submit, assert localized "email already registered" message
});
```

- [ ] **Step 2: Run both — expect FAIL (pages don't exist)**

- [ ] **Step 3: Implement the pages**

Both use `react-hook-form` + `zod` exactly like `ProfilePage.tsx`'s `accountSchema`/`passwordSchema` pattern. `LoginPage`: email + password fields, submit calls `loginWithCredentials`; on `ApiError` with `status === 401` show `auth.login.invalidCredentials`, otherwise a generic `auth.login.error`; on success, `navigate('/')`. `RegisterPage`: name, email, password, phone, division, district, language fields (same division→district cascading `useEffect` as `ProfilePage.tsx`'s `AccountCard`); submit calls `registerAccount`; on `ApiError` with `status === 409` show `auth.register.emailTaken`, else `auth.register.error`; on success, `navigate('/')`. Both pages are plain (no `RequireLogin` wrapper — they must work logged out) and add their route in `routes.tsx` alongside the other public routes.

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Update `RequireLogin.tsx`**

Keep the mock-mode "Log in (demo)" button calling `signIn()` unchanged. When `!USE_MOCK`, render the button as a `Link`/`Button` navigating to `/login` instead (same visual slot, same copy key won't fit — add `session.logIn` vs keep `session.logInDemo` for mock, pick based on `USE_MOCK`).

- [ ] **Step 6: Add the new `auth.*` and adjusted `session.*` locale keys to both `en.json` and `bn.json`**

- [ ] **Step 7: Run the full frontend test suite (`npm run test -- --run`) — expect PASS**

- [ ] **Step 8: Commit**

```bash
git add src/features/auth src/app/routes.tsx src/app/RequireLogin.tsx src/locales/en.json src/locales/bn.json
git commit -m "frontend: add real Login and Register pages"
```

---

### Task 5: `users/me` wiring (profile read + update + language)

**Files:**
- Modify: `src/api/client.ts` (`getCurrentUser`, `updateProfile`, `updateLanguage`)
- Modify: `src/features/profile/ProfilePage.tsx` (disable email field in real mode)
- Modify: `src/locales/en.json`, `src/locales/bn.json` (email-disabled hint)
- Test: extend `src/api/client.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `getCurrentUser`, `updateProfile`, `updateLanguage` keep their existing signatures/return types (`Promise<User>`) — callers in `queries.ts` need no change.

- [ ] **Step 1: Write failing tests**

```ts
it('getCurrentUser maps ProfileRead to User, defaulting notificationPrefs (backend has no such field yet)', async () => {
  mockFetchOnce(profileReadFixture); // { userId, name, email, phone, role, divisionId, districtId, alertDivisions, language, approvalStatus, organisationId }
  const user = await getCurrentUserReal();
  expect(user.notificationPrefs).toEqual({ appointmentReminders: true, donorRequests: true, reportUpdates: true });
  expect(user.email).toBe(profileReadFixture.email);
});
it('updateProfile sends nameEn/nameBn (both = input.name) and no email field, via PATCH', async () => {
  const fetchSpy = mockFetchOnce(profileReadFixture);
  await updateProfileReal({ name: 'Rafi', email: 'ignored@x.com', phone: '01700000000', divisionId: 'dhaka', districtId: 'dhaka-metro' });
  const [, init] = fetchSpy.mock.calls[0]!;
  expect(init.method).toBe('PATCH');
  const body = JSON.parse(init.body as string);
  expect(body).toMatchObject({ nameEn: 'Rafi', nameBn: 'Rafi' });
  expect(body.email).toBeUndefined();
});
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement**

Add a private `mapProfileToUser(profile: ProfileReadShape): User` helper in `client.ts` that fills `notificationPrefs` with a fixed default (`{ appointmentReminders: true, donorRequests: true, reportUpdates: true }` — backend has no such model field; this is a known, commented limitation) and copies the rest 1:1 (`userId`, `name`, `email`, `phone`, `role`, `divisionId`, `districtId`, `alertDivisions`, `language`, `approvalStatus`, `organisationId`). `getCurrentUser` real branch: `http('/users/me')` then `mapProfileToUser`. `updateProfile` real branch: `send('/users/me', 'PATCH', { nameEn: input.name, nameBn: input.name, phone: input.phone, divisionId: input.divisionId, districtId: input.districtId })` then `mapProfileToUser`. `updateLanguage` real branch: `send('/users/me', 'PATCH', { language })` then `mapProfileToUser`.

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Disable the email field in `ProfilePage.tsx`'s `AccountCard` when `!USE_MOCK`**

Add `disabled={!USE_MOCK}` to the email `Input`, with a `t('profile.account.emailLocked')` hint shown underneath when disabled (new locale key, both languages). The email schema validation and submission payload stay as-is (the real `updateProfile` branch already drops `email` server-side per Step 3).

- [ ] **Step 6: Run `npm run test -- --run src/features/profile` — expect PASS (existing ProfilePage tests, if any, still green)**

- [ ] **Step 7: Commit**

```bash
git add src/api/client.ts src/api/client.test.ts src/features/profile/ProfilePage.tsx src/locales/en.json src/locales/bn.json
git commit -m "frontend: wire profile read/update and language change to the real backend"
```

---

### Task 6: Hospitals list/detail adapter; pin doctors & divisions to mock

**Files:**
- Modify: `src/api/client.ts` (`getHospitals`, `getHospital`, `getDoctors`, `getDivisions`)
- Test: extend `src/api/client.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `getHospitals(): Promise<HospitalSummary[]>`, `getHospital(id): Promise<HospitalSummary | null>` keep their existing return shapes — no changes needed in `queries.ts`, `HospitalsPage.tsx`, etc.

- [ ] **Step 1: Write failing tests**

```ts
it('maps a backend HospitalListResponse into HospitalSummary[]', async () => {
  mockFetchOnce({ items: [hospitalListItemFixture], total: 1, page: 1, pageSize: 20 });
  const list = await getHospitalsReal();
  expect(list[0]).toEqual({ hospital: { hospitalId: hospitalListItemFixture.hospitalId, /* ... */ }, beds: { /* ... */ } });
});
it('maps beds: null to a zeroed, stale BedAvailability instead of crashing', async () => {
  mockFetchOnce({ ...hospitalListItemFixture, beds: null });
  const result = await getHospitalReal('h-1');
  expect(result!.beds).toEqual({ hospitalId: 'h-1', generalTotal: 0, generalAvailable: 0, icuTotal: 0, icuAvailable: 0, updatedAt: expect.any(String) });
});
it('getDivisions and getDoctors stay on mock even when USE_MOCK is false', async () => {
  const fetchSpy = vi.spyOn(global, 'fetch');
  await getDivisionsReal();
  await getDoctorsReal('h-1');
  expect(fetchSpy).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement**

Add `mapHospitalItem(item: HospitalListItem): HospitalSummary` in `client.ts`: nests the flat fields back under `hospital`/`beds`, and when `item.beds` is `null` substitutes `{ hospitalId: item.hospitalId, generalTotal: 0, generalAvailable: 0, icuTotal: 0, icuAvailable: 0, updatedAt: new Date(0).toISOString() }` (the existing `is_stale`/freshness UI already treats an old `updatedAt` as stale, so this reads correctly as "no data"). `getHospitals` real branch: `http<HospitalListResponse>('/hospitals')` then `.items.map(mapHospitalItem)`. `getHospital` real branch: `http<HospitalListItem>('/hospitals/{id}')` then `mapHospitalItem`, catching 404 into `null` (matches the existing `Promise<HospitalSummary | null>` contract — check how the mock implementation signals "not found" and mirror it). Change `getDoctors` and `getDivisions` to call `mockApi.getDoctors(...)`/`mockApi.getDivisions()` unconditionally (drop the `USE_MOCK ? ... : http(...)` ternary for just these two), each with a one-line comment noting the missing backend route (`GET /hospitals/{id}/doctors` and `GET /districts` don't exist).

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add src/api/client.ts src/api/client.test.ts
git commit -m "frontend: wire hospital search to the real backend, pin doctors/divisions to mock"
```

---

### Task 7: Fever log & checklist path fixes

**Files:**
- Modify: `src/api/client.ts` (`getFeverLog`, `addFeverLogEntry`, `updateFeverLogEntry`, `deleteFeverLogEntry`, `getChecklist`, `saveChecklist`)
- Test: extend `src/api/client.test.ts`

**Interfaces:** unchanged signatures; only the real-branch URL strings change.

- [ ] **Step 1: Write failing tests**

```ts
it('fever log calls hit /feverlogs, not /me/fever-log', async () => {
  const fetchSpy = mockFetchOnce([]);
  await getFeverLogReal();
  expect(fetchSpy.mock.calls[0]![0]).toContain('/feverlogs');
});
it('checklist calls hit /checklist/me, not /me/prevention-checklist', async () => {
  const fetchSpy = mockFetchOnce({ checked: [], updatedAt: null });
  await getChecklistReal();
  expect(fetchSpy.mock.calls[0]![0]).toContain('/checklist/me');
});
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement**

In `client.ts`, change the real-branch path strings only: `getFeverLog` → `http('/feverlogs')`; `addFeverLogEntry` → `send('/feverlogs', 'POST', input)`; `updateFeverLogEntry` → `send(\`/feverlogs/${entryId}\`, 'PUT', input)`; `deleteFeverLogEntry` → `send(\`/feverlogs/${entryId}\`, 'DELETE')`; `getChecklist` → `http('/checklist/me')`; `saveChecklist` → `send('/checklist/me', 'PUT', { checked })`.

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add src/api/client.ts src/api/client.test.ts
git commit -m "frontend: fix fever-log and checklist paths to match the backend routers"
```

---

### Task 8: Triage assess wiring; pin last-result to mock

**Files:**
- Modify: `src/api/client.ts` (`saveTriageResult`, `getLastTriageResult`)
- Test: extend `src/api/client.test.ts`

**Interfaces:** `saveTriageResult(outcome, answers): Promise<TriageResult>` keeps its signature (caller in `queries.ts`/`SymptomCheckerPage.tsx` passes the client-computed `outcome` unchanged); only the real branch's request/response handling changes internally.

- [ ] **Step 1: Write failing tests**

```ts
it('posts only the answers (not the client-computed outcome) to /triage/assess', async () => {
  const fetchSpy = mockFetchOnce({ outcome: 'doctor', ruleId: 'r1', reasons: [], nextSteps: [], disclaimer: { en: '', bn: '' }, saved: true });
  await saveTriageResultReal('doctor', sampleAnswers);
  const body = JSON.parse(fetchSpy.mock.calls[0]![1].body as string);
  expect(body).toEqual({ ageGroup: sampleAnswers.ageGroup, feverDays: sampleAnswers.feverDays, symptoms: sampleAnswers.symptoms, warningSigns: sampleAnswers.warningSigns, riskFactors: sampleAnswers.riskFactors });
});
it('synthesizes a TriageResult from the assess response for the query cache', async () => {
  mockFetchOnce({ outcome: 'monitor', ruleId: null, reasons: [], nextSteps: [], disclaimer: { en: '', bn: '' }, saved: true });
  const result = await saveTriageResultReal('monitor', sampleAnswers);
  expect(result).toMatchObject({ outcome: 'monitor', answers: sampleAnswers });
  expect(result.resultId).toBeTruthy();
});
it('getLastTriageResult stays on mock even when USE_MOCK is false', async () => {
  const fetchSpy = vi.spyOn(global, 'fetch');
  await getLastTriageResultReal();
  expect(fetchSpy).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement**

`saveTriageResult` real branch: `send('/triage/assess', 'POST', { ageGroup: answers.ageGroup, feverDays: answers.feverDays, symptoms: answers.symptoms, warningSigns: answers.warningSigns, riskFactors: answers.riskFactors })` (note: the backend recomputes the outcome itself — add a comment that the client-side `evaluateTriage` in `features/triage/rules.ts` and the backend's rule must be kept in sync, since the UI shows the client-computed outcome immediately and only sends answers for saving), then build the returned `TriageResult` as `{ resultId: crypto.randomUUID(), userId: '', answers, outcome, createdAt: new Date().toISOString() }` (the backend response has no `resultId`/`userId`/`createdAt`, so they're synthesized; `outcome` here is the function's own `outcome` **parameter**, not the backend response's, to stay consistent with what the UI already displayed). `getLastTriageResult` → call `mockApi.getLastTriageResult()` unconditionally, with a comment noting there's no backend GET for triage history yet.

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add src/api/client.ts src/api/client.test.ts
git commit -m "frontend: wire triage save to the real backend, pin triage history to mock"
```

---

### Task 9: Pin every remaining unbuilt endpoint to mock unconditionally

**Files:**
- Modify: `src/api/client.ts` (`getBedSummary`, `getCaseTrend`, `getDivisionDrivers`, `getPreventionTip`, `getNotifications`, `setAlertSubscription`, `getNextAppointment`, `getAppointments`, `bookAppointment`, `cancelAppointment`, `rescheduleAppointment`, `getLabs`, `sendChatMessage`, `getChatHistory`, `saveChatHistory`, `clearChatHistory`, `sendChatFeedback`, `getDonors`, `getMyDonorProfile`, `saveDonorProfile`, `setDonorAvailability`, `getMyDonorRequests`, `createDonorRequest`, `markDonorRequestFulfilled`, `getDonorInbox`, `respondToDonorRequest`, `reportDonorMisuse`, `getMyBreedingReports`, `createBreedingReport`, `changePassword`, `updateNotificationPrefs`)
- Modify: `src/api/staffClient.ts` (every function except the hospital-staff beds/doctors/schedule/slots group and `getSignups`/`decideSignup`'s admin-staff-approval pair — check against `backend/app/routers/admin.py` and `hospital_staff.py` for the exact surviving set)
- Test: extend `src/api/client.test.ts` and add `src/api/staffClient.test.ts`

**Interfaces:** no signature changes anywhere in this task — every function keeps calling the same `mockApi`/`staffMockApi` function it already calls, just unconditionally instead of behind the `USE_MOCK` ternary.

- [ ] **Step 1: Write one failing test asserting the whole group never touches `fetch`**

```ts
it('every endpoint with no backend route stays on mock when USE_MOCK is false', async () => {
  const fetchSpy = vi.spyOn(global, 'fetch');
  await Promise.all([
    getBedSummaryReal('dhaka'), getCaseTrendReal('dhaka', 'weekly'), getDivisionDriversReal('dhaka'),
    getPreventionTipReal(), getNotificationsReal(), getLabsReal(), getDonorsReal(),
    // ...one call per function in this task's list
  ]);
  expect(fetchSpy).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run — expect FAIL for the not-yet-pinned ones**

- [ ] **Step 3: Implement**

For each listed function, replace `USE_MOCK ? mock.x(...) : http(...)/send(...)` with a direct `mock.x(...)` (or `mockApi.x(...)` / `mock.x(...)` per the existing import alias in each file) call, keeping a one-line comment citing the missing backend router (e.g. `// no /donors router yet`). Do not touch `setDemoRole`, `getLatestForecast`, or any function already handled in Tasks 5–8.

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Run the full frontend suite (`npm run test -- --run`) — expect PASS**

- [ ] **Step 6: Commit**

```bash
git add src/api/client.ts src/api/staffClient.ts src/api/client.test.ts src/api/staffClient.test.ts
git commit -m "frontend: pin every endpoint without a backend route to the mock layer"
```

---

### Task 10: Env files and README

**Files:**
- Create: `.env.example` (repo root)
- Modify: `README.md` (env var table, "How to run" section)
- Verify (no edit expected): `backend/.env.example`, `backend/.env` CORS_ORIGINS already include `http://localhost:5173`

**Interfaces:** none (docs/config only).

- [ ] **Step 1: Create `.env.example`**

```
VITE_USE_MOCK=true
VITE_API_URL=http://localhost:8000/api/v1
```

- [ ] **Step 2: Update `README.md`'s env var table** (around the existing `VITE_USE_MOCK`/`VITE_API_URL` rows) to reflect the new real-mode default (`http://localhost:8000/api/v1`, not `/api`), and note which features stay simulated even with `VITE_USE_MOCK=false` (donors, labs, chat, notifications, breeding-reports, citizen appointment booking, bed/case-trend/driver/prevention-tip aggregates, password change, notification preferences, alert subscription, division districts, hospital doctor listing, triage history) — point at this plan file for the full list.

- [ ] **Step 3: Update the "How to run the full project" section** to show running the backend (`uvicorn app.main:app --reload`, already documented) alongside `VITE_USE_MOCK=false npm run dev` for integration testing.

- [ ] **Step 4: Confirm `backend/.env` and `backend/.env.example`'s `CORS_ORIGINS` already list `http://localhost:5173`** (verified in this conversation — no edit needed; if it were missing this step would add it).

- [ ] **Step 5: Commit**

```bash
git add .env.example README.md
git commit -m "docs: document VITE_API_URL real-mode default and which features stay mocked"
```

---

### Task 11: Full verification pass

**Files:** none (verification only).

- [ ] **Step 1:** `cd backend && .venv/Scripts/python -m pytest --timeout=60` (per [[backend_shell_rules]] — use the venv's python, no `| tail`) — expect all green, confirming this phase made no backend changes that broke anything.

- [ ] **Step 2:** `npm run lint` — expect 0 warnings.

- [ ] **Step 3:** `npm run test -- --run` — expect all green (this is the authoritative check that mock mode is fully unaffected).

- [ ] **Step 4:** `npm run build` — expect success.

- [ ] **Step 5:** Start the backend (`uvicorn app.main:app --reload` from `backend/`) and the frontend with `VITE_USE_MOCK=false npm run dev`. Manually verify, against the real backend:
  - Register a new citizen account, then log in with it.
  - Log out via a 401 path is not easily forced manually — instead confirm `logout` clears tokens and returns to guest state.
  - Submit a breeding-site report (expected: this still goes to the mock layer per Task 9 — confirm it still works and is visibly consistent, not that it reaches the backend).
  - View the hospital search list and one hospital's detail page (real data from Postgres via `/hospitals`).
  - View the forecast chart / division risk map (real data via `/forecasts/latest`).
  - Open Profile, confirm the account card loads real `email`/`phone`/`division`/`district`, the email field is disabled with its hint, edit the name/phone and save, and change the language.
  - Add a fever-log entry and a checklist tick, reload, confirm they persisted via the real backend.
  - Run the symptom checker to a result, confirm it saves (check network tab hits `/triage/assess`), and that "last checked" history still shows the mocked placeholder (expected, per Task 8).

- [ ] **Step 6:** Report back to the user: confirmation that all four local checks passed, plus a summary of what was verified manually and what remains simulated (the full list from Task 10's README note).
