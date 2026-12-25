/**
 * Local-first child learning profile + adaptive difficulty engine.
 * Nothing here ever leaves the device: it is stored on the device only
 * (localStorage on the web, native storage in the packaged app).
 */
import { useCallback, useEffect, useState } from "react";
import type { SkillId } from "./content";
import { setLang, type Lang } from "./i18n";
import { deleteDrawing } from "./free-draw";
import { storageGet, storageSet } from "./storage";


const KEY = "totland.profile.v1";

export interface SkillStat {
  attempts: number;
  correct: number;
  level: number; // 1..5
  streak: number;
  mastered: string[]; // e.g. letters/numbers recognised
  avgResponseMs: number;
}

export interface DayStat {
  date: string;
  minutes: number;
  games: number;
}

export interface GameStat {
  plays: number;
  stars: number;
  bestAccuracy: number;
  lastPlayed: string;
}

export interface TracingProgress {
  uppercase: string[];
  lowercase: string[];
  recentLetters: string[];
  words: Partial<Record<"2" | "3" | "4" | "5", string[]>>;
}

export interface Profile {
  childName: string;
  age: number;
  /** UI + narration language, chosen by a grown-up */
  language: Lang;
  /** set once by a grown-up at first launch */
  ageMode: "explorer" | "learner" | "reader" | null;
  characterId: string | null;
  outfit: string;
  avatarBg: string;
  onboarded: boolean;
  /** true once a grown-up has picked English or Spanish (first-launch popup) */
  languageChosen: boolean;
  narration: boolean;
  sfx: boolean;
  music: boolean;
  /** 0–1 fine-tuning of background music loudness (1 = default soft level) */
  musicVolume: number;
  reducedMotion: boolean;
  highContrast: boolean;
  /** Per-child: let tracing games accept strokes in any order (default off = numbered order). Optional so older saved profiles keep working. */
  freeTraceOrder?: boolean;
  /** Per-child Calm mode (default off): layered on top of family motion/sound/music settings, never changes them. Optional so older saved profiles keep working. */
  calmMode?: boolean;
  premium: boolean;
  stars: number;
  stickers: string[];
  badges: string[];
  companions: string[];
  gamesCompleted: number;
  skills: Record<string, SkillStat>;
  games: Record<string, GameStat>;
  days: DayStat[];
  favorites: Record<string, number>;
  recent: string[];
  /** ids of Word Find puzzles the child has completed */
  wordFinds?: string[];
  /** Successful letter forms and words traced by this child. */
  tracingProgress?: TracingProgress;
  lastAdventure?: string;
}


export const emptySkill = (): SkillStat => ({
  attempts: 0,
  correct: 0,
  level: 1,
  streak: 0,
  mastered: [],
  avgResponseMs: 0,
});

export const emptyTracingProgress = (): TracingProgress => ({
  uppercase: [],
  lowercase: [],
  recentLetters: [],
  words: {},
});

export function tracingProgressOf(p: Profile): TracingProgress {
  const progress = p.tracingProgress;
  return {
    uppercase: Array.isArray(progress?.uppercase) ? progress.uppercase : [],
    lowercase: Array.isArray(progress?.lowercase) ? progress.lowercase : [],
    recentLetters: Array.isArray(progress?.recentLetters) ? progress.recentLetters : [],
    words: progress?.words ?? {},
  };
}

export function recordTracedLetter(p: Profile, glyph: string): Profile {
  const progress = tracingProgressOf(p);
  const uppercase = glyph === glyph.toUpperCase();
  const key = glyph.toUpperCase();
  const covered = uppercase ? progress.uppercase : progress.lowercase;
  return {
    ...p,
    tracingProgress: {
      ...progress,
      uppercase: uppercase && !covered.includes(key) ? [...covered, key] : progress.uppercase,
      lowercase: !uppercase && !covered.includes(key) ? [...covered, key] : progress.lowercase,
      recentLetters: [glyph, ...progress.recentLetters.filter((item) => item !== glyph)].slice(0, 12),
    },
  };
}

export function recordTracedWord(p: Profile, word: string): Profile {
  const progress = tracingProgressOf(p);
  const tier = String(Array.from(word).length) as "2" | "3" | "4" | "5";
  const covered = progress.words[tier] ?? [];
  if (covered.includes(word)) return p;
  return { ...p, tracingProgress: { ...progress, words: { ...progress.words, [tier]: [...covered, word] } } };
}

export function wordTracingUnlocked(p: Profile, length: 2 | 3 | 4 | 5): boolean {
  const progress = tracingProgressOf(p);
  const covered = Math.min(progress.uppercase.length, progress.lowercase.length);
  const threshold = { 2: 10, 3: 14, 4: 18, 5: 22 }[length];
  return covered >= threshold;
}

export const defaultProfile = (): Profile => ({
  childName: "Friend",
  age: 4,
  language: "en",
  ageMode: null,
  characterId: null,
  outfit: "🎒",
  avatarBg: "moss",
  onboarded: false,
  languageChosen: false,
  narration: true,
  sfx: true,
  music: true,
  musicVolume: 0.5,
  reducedMotion: false,
  highContrast: false,
  premium: false,
  stars: 0,
  stickers: [],
  badges: [],
  companions: [],
  gamesCompleted: 0,
  skills: {},
  games: {},
  days: [],
  favorites: {},
  recent: [],
});


/* ------------------------------------------------------------------ *
 * Family store — several children under one account.
 * Sound/language/premium settings are shared by the whole family;
 * stars, stickers, badges and skill stats belong to each child.
 * ------------------------------------------------------------------ */

const FAMILY_KEY = "totland.family.v1";

/**
 * Premium is never trusted from device storage. It lives only in memory and is
 * set each launch from a verified source: the App Store entitlement (RevenueCat,
 * cached by the store so it works offline) or the backend subscription check.
 * Any stored `premium` value is ignored on load.
 */
let verifiedPremium = false;

/**
 * True once the first launch-time Premium check has finished, whatever the
 * answer was. Until then the OfflineGate must not decide "offline": a Premium
 * family launching with no internet still has their store answer loading.
 */
let verifiedPremiumSettled = false;

/**
 * Two independent verified sources. Games unlock when EITHER says yes, so a
 * backend that hasn't recorded an App Store purchase can never re-lock games
 * the store already unlocked.
 */
let storePremium = false;
let accountPremium = false;

function recomputePremium() {
  const value = storePremium || accountPremium;
  if (verifiedPremium === value) return;
  verifiedPremium = value;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("totland:profile"));
}

/** Apple / Google entitlement as reported on this device by RevenueCat. */
export function setStorePremium(value: boolean) {
  storePremium = value;
  recomputePremium();
}

/** Server-verified subscription for the signed-in grown-up. */
export function setAccountPremium(value: boolean) {
  accountPremium = value;
  recomputePremium();
}

/** @deprecated kept for callers that mean "the account's answer". */
export function setVerifiedPremium(value: boolean) {
  setAccountPremium(value);
}

export function setVerifiedPremiumSettled() {
  if (verifiedPremiumSettled) return;
  verifiedPremiumSettled = true;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("totland:profile"));
}

export function isVerifiedPremium(): boolean {
  return verifiedPremium;
}

export function isVerifiedPremiumSettled(): boolean {
  return verifiedPremiumSettled;
}

/** Reactive pair for components that gate on Premium being known. */
export function useVerifiedPremiumState() {
  const [state, setState] = useState(() => ({
    premium: verifiedPremium,
    settled: verifiedPremiumSettled,
  }));
  useEffect(() => {
    const sync = () => setState({ premium: verifiedPremium, settled: verifiedPremiumSettled });
    window.addEventListener("totland:profile", sync);
    return () => window.removeEventListener("totland:profile", sync);
  }, []);
  return state;
}

const SHARED_KEYS = [
  "language",
  "narration",
  "sfx",
  "music",
  "musicVolume",
  "reducedMotion",
  "highContrast",
  "premium",
  "onboarded",
  "languageChosen",
] as const;

type SharedKey = (typeof SHARED_KEYS)[number];
export type SharedSettings = Pick<Profile, SharedKey>;

export interface ChildRecord {
  id: string;
  profile: Profile;
  /** ISO timestamp of the last local change — used to resolve sync conflicts */
  updatedAt: string;
  /** set when the child has local changes not yet pushed to the account */
  dirty: boolean;
  /** true once the child has been removed locally and needs deleting remotely */
  deleted?: boolean;
}

export interface Family {
  activeChildId: string | null;
  children: ChildRecord[];
  settings: SharedSettings;
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `c_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

const sharedOf = (p: Profile): SharedSettings =>
  Object.fromEntries(SHARED_KEYS.map((k) => [k, p[k]])) as SharedSettings;

export function makeChild(name = "Friend", age = 4): ChildRecord {
  return {
    id: newId(),
    profile: { ...defaultProfile(), childName: name, age },
    updatedAt: new Date().toISOString(),
    dirty: true,
  };
}

function emptyFamily(): Family {
  const first = makeChild();
  return {
    activeChildId: first.id,
    children: [first],
    settings: { ...sharedOf(defaultProfile()), premium: verifiedPremium },
  };
}

/**
 * Families saved before the language popup existed never get asked: anyone
 * already set up, already in Spanish, or with any play history counts as chosen.
 */
export function resolveLanguageChosen(
  settings: Partial<SharedSettings> | undefined,
  children: Pick<ChildRecord, "profile">[],
): boolean {
  if (typeof settings?.languageChosen === "boolean") return settings.languageChosen;
  if (settings?.onboarded || settings?.language === "es") return true;
  return children.some(
    (c) => c.profile.onboarded || c.profile.gamesCompleted > 0 || c.profile.stars > 0 || c.profile.days.length > 0,
  );
}

/** The not-yet-saved family of a brand-new device; memory only, cleared on first save. */
let pendingFamily: Family | null = null;

export function loadFamily(): Family {
  if (typeof window === "undefined") return emptyFamily();
  try {
    const raw = storageGet(FAMILY_KEY);
    if (raw) {
      const f = JSON.parse(raw) as Family;
      if (f && Array.isArray(f.children) && f.children.length) {
        const chosen = resolveLanguageChosen(f.settings, f.children);
        f.settings = { ...sharedOf(defaultProfile()), ...f.settings, languageChosen: chosen, premium: verifiedPremium };
        if (!f.children.some((c) => c.id === f.activeChildId)) f.activeChildId = f.children[0]!.id;
        return f;
      }
    }
    // One-time migration from the older single-child store.
    const legacy = storageGet(KEY);
    if (legacy) {
      const p = { ...defaultProfile(), ...JSON.parse(legacy) } as Profile;
      const child: ChildRecord = { id: newId(), profile: p, updatedAt: new Date().toISOString(), dirty: true };
      const family: Family = {
        activeChildId: child.id,
        children: [child],
        settings: {
          ...sharedOf(p),
          languageChosen: resolveLanguageChosen(JSON.parse(legacy) as Partial<SharedSettings>, [child]),
          premium: verifiedPremium,
        },
      };
      saveFamily(family);
      return family;
    }
  } catch {
    /* fall through to a fresh family */
  }
  // Brand-new device: nothing is saved yet. Hand back the same placeholder
  // child on every call until something is saved — a new one each time used
  // to reach the account as two or three "Friend" children on first sync.
  pendingFamily ??= emptyFamily();
  return {
    ...pendingFamily,
    children: pendingFamily.children.map((c) => ({ ...c, profile: { ...c.profile } })),
    settings: { ...pendingFamily.settings, premium: verifiedPremium },
  };
}

export function saveFamily(f: Family) {
  if (typeof window === "undefined") return;
  setLang(f.settings.language);
  pendingFamily = null;
  storageSet(FAMILY_KEY, JSON.stringify(f));
  window.dispatchEvent(new CustomEvent("totland:profile"));
}


export function activeChild(f: Family): ChildRecord {
  const visible = f.children.filter((c) => !c.deleted);
  return visible.find((c) => c.id === f.activeChildId) ?? visible[0] ?? makeChild();
}

/** The profile the child screens use: their own progress + family settings. */
export function profileOf(f: Family, child: ChildRecord): Profile {
  return { ...child.profile, ...f.settings };
}

export function loadProfile(): Profile {
  if (typeof window === "undefined") return defaultProfile();
  const f = loadFamily();
  return profileOf(f, activeChild(f));
}

export function saveProfile(p: Profile) {
  if (typeof window === "undefined") return;
  const f = loadFamily();
  const child = activeChild(f);
  const rest = { ...p };
  for (const k of SHARED_KEYS) delete (rest as Record<string, unknown>)[k];
  const next: Family = {
    ...f,
    activeChildId: child.id,
    settings: sharedOf(p),
    children: f.children.map((c) =>
      c.id === child.id
        ? { ...c, profile: { ...c.profile, ...rest }, updatedAt: new Date().toISOString(), dirty: true }
        : c,
    ),
  };
  if (!next.children.some((c) => c.id === child.id)) next.children = [...next.children, { ...child, dirty: true }];
  saveFamily(next);
}

/** Apply one change to the freshest saved progress and save it straight away. */
export function updateStoredProfile(fn: (p: Profile) => Profile): Profile {
  const next = fn(loadProfile());
  saveProfile(next);
  return next;
}

/**
 * After a sync's network calls finish, keep any child changed on this device
 * while the sync was waiting (its updatedAt moved), so a stale snapshot never
 * overwrites play that happened mid-sync. Settings also come from the latest copy.
 */
export function mergeSyncedFamily(snapshot: Family, synced: Family, latest: Family): Family {
  const before = new Map(snapshot.children.map((c) => [c.id, `${c.updatedAt}|${JSON.stringify(c.profile)}`]));
  const latestById = new Map(latest.children.map((c) => [c.id, c]));
  const children = synced.children.map((c) => {
    const now = latestById.get(c.id);
    return now && before.has(c.id) && `${now.updatedAt}|${JSON.stringify(now.profile)}` !== before.get(c.id) ? now : c;
  });
  // Children created locally during the sync.
  for (const c of latest.children) if (!before.has(c.id) && !children.some((x) => x.id === c.id)) children.push(c);
  return {
    ...latest,
    children,
    activeChildId: children.some((c) => c.id === latest.activeChildId) ? latest.activeChildId : synced.activeChildId,
  };
}


const today = () => new Date().toISOString().slice(0, 10);

export function skillOf(p: Profile, skill: SkillId): SkillStat {
  return p.skills[skill] ?? emptySkill();
}

export function accuracy(s: SkillStat) {
  return s.attempts ? Math.round((s.correct / s.attempts) * 100) : 0;
}

export interface AnswerEvent {
  skill: SkillId;
  correct: boolean;
  responseMs: number;
  itemId?: string;
}

/**
 * Adaptive engine: three correct in a row levels up, two misses levels down.
 * Difficulty never drops below 1 and mistakes are never penalised in stars.
 */
export function recordAnswer(p: Profile, e: AnswerEvent): Profile {
  const s = { ...skillOf(p, e.skill) };
  s.attempts += 1;
  s.avgResponseMs = Math.round((s.avgResponseMs * (s.attempts - 1) + e.responseMs) / s.attempts);

  if (e.correct) {
    s.correct += 1;
    s.streak = s.streak > 0 ? s.streak + 1 : 1;
    if (e.itemId && !s.mastered.includes(e.itemId) && s.streak >= 2) s.mastered = [...s.mastered, e.itemId];
    if (s.streak >= 3 && s.level < 5) {
      s.level += 1;
      s.streak = 0;
    }
  } else {
    s.streak = s.streak < 0 ? s.streak - 1 : -1;
    if (s.streak <= -2 && s.level > 1) {
      s.level -= 1;
      s.streak = 0;
    }
  }

  return { ...p, skills: { ...p.skills, [e.skill]: s } };
}

/**
 * Parent-stats-only miss used by the penalty-free bespoke games: counts the
 * attempt for honest accuracy/mastery, but never touches streak, level,
 * mastered items or stars, so the child's experience is unchanged.
 */
export function recordParentMiss(p: Profile, skill: SkillId): Profile {
  const s = { ...skillOf(p, skill) };
  s.attempts += 1;
  return { ...p, skills: { ...p.skills, [skill]: s } };
}

export function recordGameComplete(p: Profile, skill: SkillId, stars: number, minutes = 1): Profile {
  const d = today();
  const days = [...p.days];
  const i = days.findIndex((x) => x.date === d);
  const existing = i >= 0 ? days[i]! : null;
  if (existing) days[i] = { date: existing.date, minutes: existing.minutes + minutes, games: existing.games + 1 };
  else days.push({ date: d, minutes, games: 1 });

  const stickers = [...p.stickers];
  return {
    ...p,
    stars: p.stars + stars,
    gamesCompleted: p.gamesCompleted + 1,
    days: days.slice(-30),
    favorites: { ...p.favorites, [skill]: (p.favorites[skill] ?? 0) + 1 },
    stickers,
  };
}

export function awardSticker(p: Profile, sticker: string): Profile {
  if (p.stickers.includes(sticker)) return p;
  return { ...p, stickers: [...p.stickers, sticker] };
}

/** Suggests what the child should practise next. */
export function recommendations(p: Profile): { skill: SkillId; reason: string }[] {
  const all = Object.entries(p.skills) as [SkillId, SkillStat][];
  if (all.length === 0)
    return [
      { skill: "letters", reason: "A great first step" },
      { skill: "numbers", reason: "Counting to 10" },
    ];
  const weak = all
    .filter(([, s]) => s.attempts >= 3)
    .sort((a, b) => accuracy(a[1]) - accuracy(b[1]))
    .slice(0, 2)
    .map(([skill, s]) => ({ skill, reason: `${accuracy(s)}% so far — more practice helps` }));
  return weak.length ? weak : [{ skill: "words", reason: "Ready for new vocabulary" }];
}

export function strengths(p: Profile) {
  return (Object.entries(p.skills) as [SkillId, SkillStat][])
    .filter(([, s]) => s.attempts >= 3 && accuracy(s) >= 80)
    .map(([skill]) => skill);
}

export function useProfile() {
  const [profile, setProfile] = useState<Profile>(defaultProfile);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setProfile(loadProfile());
    setHydrated(true);
    const sync = () => setProfile(loadProfile());
    window.addEventListener("totland:profile", sync);
    return () => window.removeEventListener("totland:profile", sync);
  }, []);

  // Every change applies to the freshest saved progress, never to this screen's
  // own copy. A game screen and the game inside it each hold a copy; saving a
  // whole stale copy used to erase what the other had just recorded.
  const update = useCallback((fn: (p: Profile) => Profile) => {
    setProfile(updateStoredProfile(fn));
  }, []);

  return { profile, update, hydrated };
}

/* ------------------------------------------------------------------ *
 * Learning engine — mastery scoring (0–100, shown to grown-ups only)
 * ------------------------------------------------------------------ */

export function masteryScore(s: SkillStat): number {
  if (!s.attempts) return 0;
  const acc = s.correct / s.attempts;
  const volume = Math.min(1, s.attempts / 20);
  const speed = s.avgResponseMs ? Math.max(0, Math.min(1, 6000 / s.avgResponseMs)) : 0.5;
  const levelBoost = (s.level - 1) / 4;
  return Math.max(0, Math.min(100, Math.round(acc * 70 + volume * 15 + speed * 5 + levelBoost * 10)));
}

export type MasteryLabel = "Beginning" | "Practicing" | "Progressing" | "Strong" | "Mastered";

export function masteryLabel(score: number): MasteryLabel {
  if (score >= 90) return "Mastered";
  if (score >= 75) return "Strong";
  if (score >= 55) return "Progressing";
  if (score >= 30) return "Practicing";
  return "Beginning";
}

export function skillMastery(p: Profile, skill: SkillId): number {
  return masteryScore(skillOf(p, skill));
}

/** Per-game session record — powers history and recommendations. */
export function recordSession(
  p: Profile,
  gameId: string,
  data: { stars: number; accuracy: number; minutes: number },
): Profile {
  const prev = p.games[gameId] ?? { plays: 0, stars: 0, bestAccuracy: 0, lastPlayed: "" };
  const recent = [gameId, ...(p.recent ?? []).filter((g) => g !== gameId)].slice(0, 12);
  return {
    ...p,
    recent,
    games: {
      ...p.games,
      [gameId]: {
        plays: prev.plays + 1,
        stars: prev.stars + data.stars,
        bestAccuracy: Math.max(prev.bestAccuracy, Math.round(data.accuracy * 100)),
        lastPlayed: new Date().toISOString(),
      },
    },
  };
}

export function awardBadge(p: Profile, badge: string): Profile {
  return (p.badges ?? []).includes(badge) ? p : { ...p, badges: [...(p.badges ?? []), badge] };
}

export function awardCompanion(p: Profile, companion: string): Profile {
  return (p.companions ?? []).includes(companion)
    ? p
    : { ...p, companions: [...(p.companions ?? []), companion] };
}

/** Badges are earned by playing, never bought. */
export function checkBadges(p: Profile): Profile {
  let next = p;
  if (p.gamesCompleted >= 1) next = awardBadge(next, "First Steps");
  if (p.gamesCompleted >= 10) next = awardBadge(next, "Ten Games");
  if (p.gamesCompleted >= 50) next = awardBadge(next, "Big Explorer");
  if (p.stars >= 25) next = awardBadge(next, "Star Collector");
  if (p.stickers.length >= 10) next = awardCompanion(next, "🐢");
  if (p.stars >= 60) next = awardCompanion(next, "🦜");
  return next;
}

/* ------------------------------------------------------------------ *
 * Family helpers + hook (grown-up screens)
 * ------------------------------------------------------------------ */

export function addChild(name: string, age: number, outfit = "🎒", avatarBg = "moss"): ChildRecord {
  const f = loadFamily();
  const child = makeChild(name || "Friend", age);
  child.profile = { ...child.profile, outfit, avatarBg, ...f.settings };
  saveFamily({ ...f, children: [...f.children, child], activeChildId: f.activeChildId ?? child.id });
  return child;
}

export function updateChild(id: string, fn: (p: Profile) => Profile) {
  const f = loadFamily();
  saveFamily({
    ...f,
    children: f.children.map((c) =>
      c.id === id ? { ...c, profile: fn(c.profile), updatedAt: new Date().toISOString(), dirty: true } : c,
    ),
  });
}

export function removeChild(id: string) {
  const f = loadFamily();
  // Free Draw artwork lives outside the profile, keyed by child — delete it too.
  deleteDrawing(id);
  const children = f.children.map((c) => (c.id === id ? { ...c, deleted: true, dirty: true } : c));
  const remaining = children.filter((c) => !c.deleted);
  saveFamily({
    ...f,
    children,
    activeChildId: f.activeChildId === id ? (remaining[0]?.id ?? null) : f.activeChildId,
  });
}

export function setActiveChild(id: string) {
  const f = loadFamily();
  if (!f.children.some((c) => c.id === id && !c.deleted)) return;
  saveFamily({ ...f, activeChildId: id });
}

export function useFamily() {
  const [family, setFamily] = useState<Family | null>(null);

  useEffect(() => {
    setFamily(loadFamily());
    const sync = () => setFamily(loadFamily());
    window.addEventListener("totland:profile", sync);
    return () => window.removeEventListener("totland:profile", sync);
  }, []);

  const children = (family?.children ?? []).filter((c) => !c.deleted);
  return { family, children, activeId: family?.activeChildId ?? null, hydrated: family !== null };
}
