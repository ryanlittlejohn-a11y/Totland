# Three separate questions: backend address, duplicate placeholder children, children older than 6

Nothing has been changed for this plan. Each proposal can be approved or declined on its own. None touches purchases, sign-in code, the parental gate, the narration limit or packages, and nothing is published.

---

## Proposal 1: the `.env` address change

### Who changed it

- I did not edit `.env`. It already showed as modified when I first looked at the project state at 00:35 UTC, before I had written any code in that turn.
- Commit `5715c09` ("Update plan") is an automatic platform save, not one of my commits. It swept up everything in the working folder at that moment: the `.env` change plus my two in-progress files. My own commit for that work is `ea046ec` and does not include `.env`.
- The sign-in session the platform issued to my test browser in the same turn was already keyed to the new address, which fits a platform-side switch. I could not find a published Lovable page that describes this switch, so "the platform changed it" is my conclusion from the evidence, not a documented fact.

### Is it the same backend and data

Yes, as far as I can test read-only. I asked both addresses the same questions and got identical answers:

- Same sign-in settings (email, Google and Apple on).
- Same signing keys.
- Same database answer and same storage answer for a voice clip.
- The project ID in `.env` is unchanged.

### What keeps working

- **Sign-up, sign-in, confirmation emails:** both addresses reach the same sign-in service. Google sign-in started from the new address still returns through the old `supabase.co` address, so links and callbacks that point at the old address keep working.
- **Paddle and RevenueCat webhooks:** they call `totland.app/api/public/...`, not the backend address, so they are unaffected.
- **voice-clips storage:** read on the server through the backend address; both resolve to the same bucket.
- **iOS app on Codemagic:** `.env` is tracked in the repository and `bun run build:app` reads it, so the next build will bundle the new address.

### One real side effect to know about

The app keeps a signed-in parent's session under a name derived from the backend address (the generated client sets no fixed name). With the new address that name changes, so:

- On the website after the next publish, and in the iOS app after the next build, a parent who is already signed in will most likely appear signed out once and need to sign in again.
- Children, stars and settings on the device are not affected.
- Apple or Google Play Premium is not affected (it comes from the store on the device).
- A web (Paddle) subscriber using the app would lose Premium until they sign in again.

I have not reproduced this sign-out on a real device; it follows from how the session is stored.

### Recommendation

Leave it to the platform: do not revert, and do not hand-edit `.env` (it is a platform-managed file, and a manual revert would likely be overwritten again). Decision for you:

- **1a (recommended):** keep it, accept a one-time re-sign-in, and verify on TestFlight before releasing the next iOS build: sign in on the current build, install the new build over it, and check whether you are still signed in and whether Premium shows.
- **1b:** if a silent sign-out is not acceptable, I can plan a small carry-over of the saved session from the old name to the new one at app start. That is a sign-in area change and would need its own approval; I am not proposing it now.

---

## Proposal 2: duplicate placeholder "Friend" children

### Cause

- `src/lib/profile.ts` lines 307–314: `emptyFamily()` creates a child with a new random id every time it is called.
- `src/lib/profile.ts` line 364: on a device with nothing saved yet, `loadFamily()` returns `emptyFamily()` without saving it, so every call invents a different child.
- `src/hooks/useChildSync.ts` line 41: the sync loads the family (child A, never saved) and line 64 uploads it.
- `src/hooks/useChildSync.ts` line 94: it calls `loadFamily()` again to pick up play during the sync. Still nothing saved, so it gets a different child B.
- `src/lib/profile.ts` line 431: `mergeSyncedFamily` treats B as "created locally during the sync" and keeps it, marked unsaved, so the next sync uploads B too.

Result: two (sometimes three) "Friend" rows from one new device. My sync check last turn showed exactly this: two on the first browser, three more on the second.

### How many real families

Read-only count of all 14 rows in 6 accounts:

- 1 account has two untouched "Friend" rows created in the same second (the clear duplicate pattern).
- 2 accounts have a single untouched "Friend" row (one placeholder, not a duplicate).
- Your own account has three rows named "Friend", but each has some play on it, so none is an untouched placeholder.
- 1 account has five children created in the same minute with other names, and 1 has a single row; neither matches the pattern.

So one account is clearly affected today, by one extra row.

### Smallest fix

One file, `src/lib/profile.ts`: remember the first placeholder family in memory, so repeated `loadFamily()` calls on a brand-new device return the same child until it is saved. About four lines.

- It deletes nothing and changes no saved data.
- It does not write to device storage any earlier than today, so it cannot overwrite a real child's progress on a phone whose saved data has not finished loading.
- Once anything is saved, the existing code path is used exactly as now.

Tests: two `loadFamily()` calls on an empty device return the same child id; a simulated first sync leaves exactly one child; a device with saved children is unaffected; existing 188 tests still pass. Then repeat the two-browser sync check with a temporary test parent and confirm one row per new device, removing only the rows that check creates.

What it does not fix: a new device signing in to an account that already has children still adds its one placeholder "Friend". Stopping that needs a sync rule ("do not upload an untouched placeholder when the account already has children"); I can plan it separately if you want it.

### Safe cleanup of existing duplicates (described only, not run)

- Candidates: rows named "Friend" with 0 stars, 0 games, no days played, no stickers, no skills, not onboarded.
- Only in accounts where another child remains, keeping the oldest row, so no account ends up with no child.
- List the exact row ids for your approval first, then delete by those ids only.
- Today that would be 1 row. Devices that still hold the removed child would simply stop seeing it after their next sync only if it is unedited there; a device that has since played on it would upload it again, so no progress is lost.

---

## Proposal 3: children older than 6

### What the app does today for ages 7 to 12

- **Onboarding (`welcome.tsx`):** asks for an age group (Explorer, Learner, Reader), not a number, and stores age 3, 4 or 5 from it. An older child picks Reader.
- **Parent screens (`parent.children.tsx`, `parent.index.tsx`):** three age boxes with arrows limited to 2–6. Typing 7–12 is accepted and saved; only the arrows stop at 6, and the browser may mark the box as out of range.
- **Which games show (`play.$area.index.tsx` line 18, `world.$worldId.tsx` line 33):** the chosen age group decides. Age is only a fallback when no group was chosen: 3 or under is Explorer, 4 is Learner, anything higher is Reader. So 7–12 lands on Reader, the most advanced set, and "Show all ages" still works.
- **Difficulty:** adapts per skill from the child's answers, not from age, so it behaves the same above 6.
- **Sync and validation:** the server check from last turn accepts whole-number ages 0–12, and the database column has no age limit. Nothing rejects a 7–12 year old.

Conclusion: older children are not blocked anywhere. The only rough edge is the arrows stopping at 6.

### Smallest change

- Raise the upper limit on the three age boxes from 6 to 12 (two files, three numbers). No wording changes, so nothing that says "ages 2–6" in the app, store, website or marketing is touched.
- Keep the validation ceiling at 12. It matches the boxes, and the lower bound stays 0 so a box that is briefly empty while being retyped does not pause sync.
- No change to age groups, game lists or difficulty.

Tests: add a validation test that ages 7 and 12 are accepted and 13 rejected; check in the preview that the arrows reach 12, that a 9-year-old profile shows the Reader games, and that it syncs.

If you would rather not invite ages above 6 in the interface at all, the alternative is to change nothing: it already works when typed.

---

## Technical details

- Proposal 1: both hosts returned byte-identical `/auth/v1/settings` and JWKS, the same REST and storage status codes, and the same Google authorize redirect (callback on `zxxwhsgcryyzfjfeqahg.supabase.co`). `src/integrations/supabase/client.ts` (generated, not to be edited) passes no `storageKey`, so supabase-js derives `sb-<host label>-auth-token` from the URL.
- Proposal 2: add `let pendingFamily: Family | null` in `profile.ts`; `loadFamily()` fallthrough returns `pendingFamily ??= emptyFamily()`; `saveFamily()` clears it. The `premium` field on the cached settings is refreshed from `verifiedPremium` on each return, as the stored path does.
- Proposal 3: `max={6}` to `max={12}` at `parent.children.tsx` lines 75 and 158 and `parent.index.tsx` line 326; `children.functions.ts` age rule unchanged.

## Decisions needed

1. Proposal 1: keep and test on TestFlight (1a), or plan the session carry-over (1b)?
2. Proposal 2: approve the in-memory fix? Do you also want the exact cleanup list prepared for approval?
3. Proposal 3: raise the age boxes to 12, or leave everything as is?
