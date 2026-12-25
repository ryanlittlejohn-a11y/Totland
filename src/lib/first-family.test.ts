import { beforeEach, describe, expect, it } from "vitest";

const store = new Map<string, string>();
(globalThis as Record<string, unknown>)["window"] = Object.assign(new EventTarget(), {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

const { loadFamily, saveFamily, mergeSyncedFamily, makeChild, updateStoredProfile, recordGameComplete } =
  await import("./profile");

/** A device with nothing saved: also forget any placeholder from the previous test. */
function brandNewDevice() {
  saveFamily(loadFamily());
  store.clear();
}

beforeEach(brandNewDevice);

describe("first family on a brand-new device", () => {
  it("returns the same placeholder child on every load until something is saved", () => {
    const a = loadFamily();
    const b = loadFamily();
    expect(a.children).toHaveLength(1);
    expect(b.children.map((c) => c.id)).toEqual(a.children.map((c) => c.id));
    expect(b.activeChildId).toBe(a.activeChildId);
  });

  it("does not write to device storage just by loading", () => {
    loadFamily();
    loadFamily();
    expect(store.size).toBe(0);
  });

  it("a first sync leaves exactly one child", () => {
    // What useChildSync does: load, upload, then load again and merge.
    const local = loadFamily();
    const synced = { ...local, children: local.children.map((c) => ({ ...c, dirty: false })) };
    saveFamily(mergeSyncedFamily(local, synced, loadFamily()));
    const after = loadFamily();
    expect(after.children).toHaveLength(1);
    expect(after.children[0]!.id).toBe(local.children[0]!.id);
    expect(after.children[0]!.dirty).toBe(false);
  });

  it("changing a loaded copy does not leak into the next load", () => {
    const a = loadFamily();
    a.children[0]!.profile.stars = 99;
    a.children.push(makeChild("Extra"));
    const b = loadFamily();
    expect(b.children).toHaveLength(1);
    expect(b.children[0]!.profile.stars).toBe(0);
  });

  it("play on the placeholder is saved to that same child", () => {
    const id = loadFamily().children[0]!.id;
    updateStoredProfile((p) => recordGameComplete(p, "letters", 3, 1));
    const f = loadFamily();
    expect(f.children).toHaveLength(1);
    expect(f.children[0]!.id).toBe(id);
    expect(f.children[0]!.profile.stars).toBe(3);
  });

  it("a device with saved children is unaffected", () => {
    const mia = makeChild("Mia", 5);
    const leo = makeChild("Leo", 3);
    const base = loadFamily();
    saveFamily({ ...base, children: [mia, leo], activeChildId: leo.id });
    const f = loadFamily();
    expect(f.children.map((c) => c.profile.childName)).toEqual(["Mia", "Leo"]);
    expect(f.activeChildId).toBe(leo.id);
  });

  it("a wiped device gets a fresh placeholder, not the old one", () => {
    const first = loadFamily().children[0]!.id;
    saveFamily(loadFamily());
    store.clear();
    expect(loadFamily().children[0]!.id).not.toBe(first);
  });
});
