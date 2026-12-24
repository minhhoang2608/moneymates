---
name: mobile-conventions
description: Conventions for apps/mobile – Expo dev build with TypeScript, expo-router tabs, expo-sqlite + Drizzle sync-ready schema, Zustand, TanStack Query, folder layout, Vietnamese UI strings, E2E mode and design references. Load for any area:mobile work.
---

# Mobile conventions (`apps/mobile`)

## Stack (from docs/tech-stack.md, do not substitute)

Expo SDK (latest stable) with a **development build** (not Expo Go, because the speech module is native) · TypeScript strict · `expo-router` · `expo-sqlite` + **Drizzle ORM** (schema and migrations in TS) · Zustand (UI state) · TanStack Query + `fetch` (API) · `expo-camera` (QR scan) · `expo-image-picker` · `react-native-qrcode-svg` · `expo-media-library` + `expo-sharing` · `expo-linking` + `expo-clipboard` · `expo-local-authentication`. Builds go through EAS (human-run).

## Layout

```text
apps/mobile/
  app/                     expo-router routes
    (tabs)/                index (Home) · history (Lịch sử) · groups (Nhóm) · profile (Hồ sơ); "+" in the tab bar centre
    ...                    modal and stack screens from the screen table in docs; the tab bar stays visible on every page
  src/
    lib/                   pure logic, no React: vietqr/, money/, split/, settlement/, stats/, category/
    db/                    Drizzle schema.ts, migrations/, repositories/
    api/                   API client + TanStack hooks (/ai/*, /me/features)
    stores/                Zustand stores
    components/            shared UI
    i18n/vi.ts             all Vietnamese UI strings
    e2e/                   E2E-mode adapters (mock scanner, voice, AI, bank opener)
  e2e/fixtures/            qr.json, voice.json, ai.json
  .maestro/                Maestro flows
```

## Package scripts (CI contract)

`lint` (ESLint + Prettier check), `typecheck` (`tsc --noEmit`), `test` (Jest), `test:golden` (runs `../../tests/golden`). Commit `package-lock.json`.

## Data rules

- Table and field names mirror docs → "Mô hình dữ liệu sơ bộ", and match the Django models. Use snake_case columns.
- Every table: `id` TEXT UUID v4 generated on the device, `created_at`, `updated_at` (ISO UTC), `deleted_at` (nullable), `owner_id` (nullable, personal data). Group data carries `group_id`. `GroupMember` has a nullable `user_id`.
- Amounts are INTEGER in the currency's smallest unit + `currency`. See `money-logic`.
- Repositories always filter `deleted_at IS NULL`, set `updated_at` on every write, and soft-delete instead of `DELETE`.
- Default categories are seeded by migration. They can't be deleted, but their icon and colour can change. Deleting a custom category moves its transactions to "Khác".

## UI rules

- All strings live in `src/i18n/vi.ts`, Vietnamese, exactly as in the docs ("Thanh toán", "Tổng kết", "Ghi vào", "QR chung", "Đã trả", "Khác"…).
- **Design source:** `docs/design/README.md` (screen → file map, tokens, motion) and `docs/design/screens/<Name>.dc.html`. Each screen is plain HTML with inline CSS at 390 × 844. Read the screen file for the ticket's screen and reproduce its layout, spacing, colours and copy in React Native. Font: Inter (via `expo-font`). App icon: `docs/design/logo/icon.svg`. Don't invent a logo or a colour.
- **Themes:** Sáng / Tối / Tự động (follows the system, default). Every token in `src/theme.ts` has a light and a dark value, named as in the README. Components read the active theme and never hard-code hex values. Check every new screen in both themes. QR codes are always black on white.
- **Performance:** the targets are in the plan, section "Hiệu năng" (5,000 expenses). Day and month totals come from one SQL `GROUP BY` query with an index that `EXPLAIN QUERY PLAN` shows is used, never one query per day or row. Long lists use a virtualised list with stable keys, memoised rows and paging. Animations run on the UI thread with Reanimated and animate only transform and opacity where possible. Loops stop when hidden or in the background. Select narrow slices from Zustand stores. Load heavy screens (camera, OCR, chat) only when opened.
- **Motion** respects "reduce motion" and never blocks input.
- **Every expense belongs to a group.** New rows always have `group_id` and `type = expense`. Rows with a null `group_id` are old personal data: keep them in the database, never show or count them. Migrations never drop a table or a column.
- **Every delete asks for confirmation** in a popup.
- **Mate:** on-device rules first, the AI only as a fallback. Send the AI only the sentence, the category list and the current group's member names. Never show text written by the AI: answers come from templates in `vi.ts` with numbers computed on the device. Anything outside group expenses gets the fixed refusal from the docs. Mate never deletes data or changes settings.
- Every interactive element has a `testID` (kebab-case, e.g. `qr-confirm-pay-button`) for Maestro.
- Offline first: every core flow works without network. Only `/ai/*` needs network, and AI failure falls back to the manual form with category "Khác".

## Mock-first API

The mobile ticket does not wait for the backend. Every API call goes through an interface in `src/api/` with two adapters per endpoint: `mock` (in `src/api/mock/`, backed by fixtures in `e2e/fixtures/`) and `live` (`fetch` + TanStack Query). The ticket's contract (path, request and response JSON, error codes) is the single source of truth: the mock must return exactly that shape, including the error cases (timeout, 429 `rate_limited`, 503 `ai_unavailable`). A registry (for example `apiAdapters`) maps each endpoint to `mock` or `live`; new endpoints start as `mock` until the **integration ticket** switches them to `live` and adds the contract check that validates the fixtures against the real response. Business logic and screens only see the interface.

## E2E mode

`EXPO_PUBLIC_E2E=1` swaps in the adapters from `src/e2e/` (see the `testing-strategy` skill): deep link scan, fixture voice and AI, and a fake bank opener. Production code depends on interfaces, and E2E adapters are chosen at startup. Never ship test-only branches inside business logic.

## Secrets and config

The API base URL and the app's request-limit secret come from `EXPO_PUBLIC_*` env vars at build time. Document them in `apps/mobile/.env.example`. The app never contains the OpenRouter key or DB credentials.
