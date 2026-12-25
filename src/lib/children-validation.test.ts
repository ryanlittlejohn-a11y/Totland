import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["middleware", "inputValidator", "handler"]) chain[k] = () => chain;
  return { createServerFn: () => chain };
});

const { parseChildInput, parseChildDelete, MAX_CHILD_DATA_BYTES } = await import("./children.functions");
const { defaultProfile } = await import("./profile");

const ID = "53ffdb7d-1981-4c53-b9a1-a8e768737c42";
const save = (over: Record<string, unknown> = {}, progress: unknown = defaultProfile()) => ({
  id: ID,
  name: "Mia",
  age: 4,
  outfit: "🎒",
  avatarBg: "moss",
  data: typeof progress === "string" ? progress : JSON.stringify(progress),
  ...over,
});

describe("child profile save rules", () => {
  it("accepts a normal profile exactly as the app sends it", () => {
    const out = parseChildInput(save());
    expect(out.name).toBe("Mia");
    expect(JSON.parse(out.data)).toEqual(defaultProfile());
  });

  it("accepts a very large star count: there is no star ceiling", () => {
    const p = { ...defaultProfile(), stars: 456274, gamesCompleted: 228131 };
    expect(() => parseChildInput(save({}, p))).not.toThrow();
  });

  it("accepts progress with no stars or gamesCompleted yet", () => {
    expect(() => parseChildInput(save({}, {}))).not.toThrow();
  });

  it("rejects progress over 64 KB", () => {
    const big = { ...defaultProfile(), pad: "x".repeat(MAX_CHILD_DATA_BYTES) };
    expect(() => parseChildInput(save({}, big))).toThrow();
  });

  it("accepts progress just under 64 KB", () => {
    const near = { pad: "x".repeat(MAX_CHILD_DATA_BYTES - 100) };
    expect(() => parseChildInput(save({}, near))).not.toThrow();
  });

  it.each([["an array", "[]"], ["a string", '"{}"'], ["null", "null"], ["a number", "5"], ["broken JSON", "{oops"]])(
    "rejects progress that is %s",
    (_label, text) => {
      expect(() => parseChildInput(save({}, text))).toThrow();
    },
  );

  it.each([-1, 2.5, "25", null])("rejects stars of %p", (stars) => {
    expect(() => parseChildInput(save({}, { ...defaultProfile(), stars }))).toThrow();
  });

  it.each([-1, 0.5, "10"])("rejects gamesCompleted of %p", (gamesCompleted) => {
    expect(() => parseChildInput(save({}, { ...defaultProfile(), gamesCompleted }))).toThrow();
  });

  it.each(["", "abc", "c_k3j2h1", `${ID}x`])("rejects child id %p on save and delete", (id) => {
    expect(() => parseChildInput(save({ id }))).toThrow();
    expect(() => parseChildDelete({ id })).toThrow();
  });

  it("accepts a UUID on delete", () => {
    expect(parseChildDelete({ id: ID })).toEqual({ id: ID });
  });

  it("rejects a name over 40 characters and saves a blank one as Friend", () => {
    expect(() => parseChildInput(save({ name: "x".repeat(41) }))).toThrow();
    expect(parseChildInput(save({ name: "x".repeat(40) })).name).toHaveLength(40);
    expect(parseChildInput(save({ name: "  " })).name).toBe("Friend");
  });

  it("rejects ages that are not whole numbers or are far outside the app's range", () => {
    for (const age of [2, 6]) expect(() => parseChildInput(save({ age }))).not.toThrow();
    for (const age of [3.5, -1, 13, "4"]) expect(() => parseChildInput(save({ age }))).toThrow();
  });

  it("accepts children older than 6, up to 12", () => {
    for (const age of [7, 12]) expect(parseChildInput(save({ age })).age).toBe(age);
    expect(() => parseChildInput(save({ age: 13 }))).toThrow();
  });

  it("rejects over-long outfit and background values", () => {
    expect(() => parseChildInput(save({ outfit: "x".repeat(17) }))).toThrow();
    expect(() => parseChildInput(save({ avatarBg: "x".repeat(25) }))).toThrow();
    expect(() => parseChildInput(save({ outfit: "🕶️", avatarBg: "" }))).not.toThrow();
  });
});
