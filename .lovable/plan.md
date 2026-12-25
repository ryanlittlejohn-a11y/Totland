# Two security warnings: explanation and separate proposals

Nothing has been changed. Each proposal below can be approved or declined on its own. Neither one needs a change to the parental gate, sign-in or sign-up, the purchase, restore or payment flows, the narration limit, the voice-clips bucket, or any dependency.

Both findings are rated Warning. Neither lets anyone read another family's data, and neither spends your money.

---

## Proposal A: "Any signed-in user can keep premium access offline"

### 1. What is exposed today

The scanner's title overstates it. This is not "any signed-in user": it needs a family that really did have Premium, and it is about how long Premium stays on after it is withdrawn.

How it works now (read from `src/hooks/useEntitlementSync.ts`, `src/lib/profile.ts`, `src/components/OfflineGate.tsx`):

- Premium is held only in memory as two answers that are combined: the store's answer (Apple/Google, through RevenueCat's on-device record) and the account's answer (our `subscriptions` table, written only by the Paddle and RevenueCat webhooks). It is never read from device storage.
- When the launch check runs with no internet, it keeps whatever answer it last had (`if (offline) return;`, line 66).
- When the store says "no", the launch check never clears an earlier store "yes" from the same session. Only the subscription screen (`useStoreEntitlement`) and sign-out clear it.

Concrete example: a parent buys Premium in the iPhone app, gets a refund from Apple, and keeps the phone in airplane mode. The refund reaches our backend (the row becomes `expired`), but the phone cannot hear about it, so Premium games and offline play keep working until the phone is next online. Smaller variant: the app stays open across an expiry and keeps Premium until it is restarted.

Who can do it: only someone who already paid at least once, and only on their own device.

Cost: no money leaves your account. Offline play uses no backend and no narration credits. It is lost revenue from a refunded or lapsed customer, limited to the time their device stays offline.

One thing I could not confirm from here: how long RevenueCat's own on-device record keeps saying "active" with no internet. That is decided inside their SDK, not in our code.

### 2. Smallest fix

A device with no internet cannot learn about a refund, so no change can close this fully without weakening offline Premium, which you require to keep working. The honest choice is between:

- **A1 (recommended): accept and record it.** No code change. Mark the finding as accepted with the reason "offline Premium is a paid feature; access is re-checked whenever the device is online; exposure is limited to previously paying customers." Smallest possible, zero risk to paying families.
- **A2 (optional small tightening), one file, `src/hooks/useEntitlementSync.ts`:** when the launch check gets a definite store answer of "no" while online, also call `setStorePremium(false)` before asking the backend. A failed or timed-out store check must stay "unknown" and change nothing, so `storePremium()` would return `true | false | null` instead of `true | false`. This closes the "app left open after refund or expiry" variant once the device is online again. It does not change anything while offline.

I do not recommend a third option (expiring Premium on a timer while offline): it would need the expiry date kept somewhere and could lock out a paying family on a long trip.

### 3. What it could break

- A1: nothing; no code changes.
- A2, checked path by path:
  - Premium family offline, after purchase, restore or reinstall: unchanged. The new line only runs when the device is online and the store gave a definite "no".
  - Paddle web subscription: unchanged. The web has no store answer; the backend answer still decides.
  - Apple purchase and restore: the purchase and restore code (`StorePurchasePanel.tsx`, `purchases.ts`) is not touched. Risk to check: straight after a purchase, the store must already answer "yes" so the new line cannot briefly lock games. Covered by the test below.
  - Sign-in and sign-up: untouched. Sign-out already clears the store answer today.
  - Child profile sync and stars: untouched.
- A2 is a subscription-area change, so it needs your explicit approval under your standing rule.

### 4. Testing and data

- Before: add a failing test showing store "yes" then store definite "no" (online) leaves Premium on.
- After (A2): tests for definite "no" online clears it; store unknown/timeout keeps it; offline keeps it; store "yes" plus backend "no" stays unlocked; purchase then immediate re-check stays unlocked. Existing `premium-sources.test.ts` must still pass.
- Device check for you on TestFlight, since I cannot run Apple purchases here: buy or restore, airplane mode, relaunch, confirm Premium offline still works.
- No data migration. No existing rows touched. No database, policy or setting change.

---

## Proposal B: "Any signed-in user can give their child unearned stars"

### 1. What is exposed today

- Table `public.child_profiles`, column `data` (the child's saved progress as JSON: stars, games completed, badges, companions, stickers).
- Written by the `upsertChild` server action in `src/lib/children.functions.ts`. It requires sign-in, forces `user_id` to the caller, and saves whatever JSON text it is sent with no checks on its content or size.
- The table's policies already limit every read and write to the parent's own rows (`auth.uid() = user_id`). I confirmed a parent cannot touch another family's children.

Concrete example: a signed-in parent sends their own child's profile with `"stars": 999999`. It is saved, synced back to their devices, and the badge rules (`checkBadges` in `profile.ts`) then award "Star Collector" and the parrot companion.

Who can do it: any signed-in parent, to their own children only.

Cost: fairness only, and only inside their own family. Stars buy nothing: Premium games are locked by the verified Premium answer, never by stars, and a `premium` value inside this JSON is ignored on load. There are no leaderboards or shared rewards. The one real (small) risk is that the action accepts JSON of any size, so someone could store very large rows.

By design, progress is earned on the device (so play works offline) and then copied up, so the backend can never prove a star was earned. A parent can already do the same by editing their own device's storage.

Live data, read-only check: 14 child profiles in 6 families; largest row is 5.6 KB. One family has two children with 456,274 and 187,065 stars and 228,131 and 62,355 games completed, both last saved 2026-11-06. That is not normal play. I have not determined whether it was testing, deliberate editing or a counting bug.

### 2. Smallest fix

One file, `src/lib/children.functions.ts`, validation only (using `zod`, already installed):

- `id` must be a UUID; `name` 1 to 40 characters; `age` a whole number in the app's range; `outfit` and `avatarBg` short strings.
- `data` must be at most 64 KB of text, parse to a plain object, and have `stars` and `gamesCompleted` as non-negative whole numbers when present.
- Bad input is rejected with a clear error instead of being saved.

Why this is the smallest: no database, policy, trigger or client change, and it closes the only part with a real cost (unbounded size and malformed data). It does not, and cannot, prove stars were earned. I would then mark the "unearned stars" part as accepted with that reason.

Not proposed: a star ceiling or a "stars may only grow by N per save" rule. The first would block the family above from syncing; the second would reject a child who played for days offline and then syncs.

Optional separate step, only if you want it: look into the one family with very high counts (read-only) to rule out a counting bug.

### 3. What it could break

- Stars earned normally: unaffected. No limit on how many, only that the number is a real, non-negative whole number.
- Child profile sync: the sync sends exactly these fields today. Risk to check: a child name longer than the cap, or an old profile with an unexpected shape, would stop syncing for that child. I will set the caps from what the app's own screens allow and confirm all 14 existing rows pass before changing anything.
- Offline Premium, Paddle, Apple purchase and restore, sign-in and sign-up: not touched; this action is not on any of those paths.

### 4. Testing and data

- Before: read-only query confirming every existing row passes the proposed rules (size and number checks already confirmed: max 5.6 KB, no non-numeric stars).
- After: tests for a normal profile accepted; a large-star profile accepted; oversized data rejected; non-object data rejected; negative or text stars rejected; bad id rejected. Then one real sync in the preview with a signed-in test parent, checking the row saves and reads back.
- No data migration. No existing rows changed. No policy or database change.

---

## Technical details

- A2 change: in `verify()`, `storePremium()` returns `null` on unavailable/timeout/throw; `if (fromStore === true) { setStorePremium(true); return; }`, then `if (fromStore === false && !offline && !cancelled) setStorePremium(false);`. The offline early return on line 66 stays as is. New tests sit beside `premium-sources.test.ts`.
- B change: replace the pass-through `inputValidator` in `upsertChild` with a zod schema plus a `superRefine` on `data` (length, `JSON.parse`, plain object, numeric fields). `listChildren` and `deleteChild` unchanged apart from a UUID check on `deleteChild`'s `id`.
- Neither proposal bundles package updates or unrelated roadmap edits, and nothing is published.

## Decisions needed

1. Proposal A: A1 (accept, no code) or A2 (small tightening)?
2. Proposal B: approve the validation, and accept the "cannot prove stars were earned" remainder?
3. Should I look into the one family with very high star counts as a separate read-only check?
