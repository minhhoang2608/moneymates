# MoneyMates mobile

Expo (React Native, TypeScript). See `.env.example` for placeholders.

## Environment variables

- `EXPO_PUBLIC_API_URL`: base URL of the Django API.
- `EXPO_PUBLIC_APP_SECRET`: shared secret sent as `X-App-Secret` (server `APP_SHARED_SECRET`). It is embedded in the bundle: a rate-limit secret, not an API key. CI build jobs must pass `APP_SHARED_SECRET` and `API_URL` as these two variables.
- `EXPO_PUBLIC_E2E`: `1` swaps in mock adapters (no network); `0` in production.
- `EXPO_PUBLIC_BUILD_SHA` (optional): short commit hash (7–12 hex characters) shown next to the version in Cài đặt. Without it, `app.config.ts` uses `git rev-parse --short HEAD`; when neither works, only the version is shown.

## API client (`src/api`)

- `apiGet`, `apiPost(path, body, { timeoutMs })` (JSON) and `apiPostMultipart(path, form, { timeoutMs })` (FormData, no manual content type; longer default timeout).
- Every request sends `X-App-Secret` and `X-Device-Id` (a UUID generated once, stored in `app_setting` key `device_id`).
- Failures throw `ApiError` with `status` and `code` and a Vietnamese `message` (`vi.apiErrors`).

## E2E adapter seam

With `EXPO_PUBLIC_E2E=1` the client never calls `fetch`. Register canned responses with `registerE2eApiFixture("POST", "/ai/parse-text", value)` from `src/e2e/apiAdapter.ts`; unknown routes fail with a `network` ApiError. Tests can also use `setApiAdapter()`.

## Performance data set and timing checks

The targets in the plan (§ 9 "Hiệu năng") are measured on 5.000 group expenses in 30 groups of 10 people over 24 months, with splits and settlements. `src/db/perf` builds that data set. The same end month and seed always give identical rows.

- `npm run perf:seed` writes it to `perf/out/moneymates-perf.db` (git-ignored) and prints the row counts. Set `PERF_END_MONTH=YYYY-MM` to change the last month (default `2026-12`).
- `npx jest perf.targets` times the queries behind Home, the day popup and Lịch sử, the Mate rules, and saving, editing and deleting. The thresholds are in `src/lib/perf/targets.ts`; the test doubles them because shared CI runners are noisy. It does not measure rendering.
- In an E2E build, opening `moneymates:///?e2e_perf_seed=1` from a stopped app seeds the database before Home appears, with the current month as the last month. `.maestro/perf-seed.yaml` does this. Other builds ignore the parameter.
