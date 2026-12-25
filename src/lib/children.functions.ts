import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface RemoteChild {
  id: string;
  name: string;
  age: number;
  outfit: string;
  avatarBg: string;
  /** the child's saved progress, as JSON text */
  data: string;
  updatedAt: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const childId = z.string().regex(UUID, { message: "Invalid child id." });

/** Largest saved progress we accept, in bytes of JSON text. */
export const MAX_CHILD_DATA_BYTES = 64 * 1024;

const wholeNumber = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/**
 * Shape checks for a child profile save. Progress is earned on the device and
 * copied up, so this cannot prove stars were earned — it only keeps malformed
 * or oversized rows out. There is deliberately no ceiling on stars.
 */
const childInput = z.object({
  id: childId,
  // The grown-up screen lets the name box be emptied; the app's own default is used then.
  name: z
    .string()
    .max(40, { message: "Name must be 40 characters or less." })
    .transform((v) => (v.trim() === "" ? "Friend" : v)),
  // The app offers 2–6; the age box can briefly hold 0 while being retyped.
  age: z.number().int().min(0).max(12),
  outfit: z.string().max(16).optional(),
  avatarBg: z.string().max(24).optional(),
  data: z.string().superRefine((text, ctx) => {
    if (new TextEncoder().encode(text).length > MAX_CHILD_DATA_BYTES) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Saved progress is too large." });
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Saved progress is not valid JSON." });
      return;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Saved progress must be an object." });
      return;
    }
    const progress = parsed as Record<string, unknown>;
    for (const key of ["stars", "gamesCompleted"] as const) {
      if (key in progress && !wholeNumber(progress[key])) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${key} must be a whole number of 0 or more.` });
      }
    }
  }),
});

/** Validates a child profile save; throws on anything malformed. */
export const parseChildInput = (input: unknown) => childInput.parse(input);
/** Validates a child delete; throws unless the id is a UUID. */
export const parseChildDelete = (input: unknown) => z.object({ id: childId }).parse(input);

/** Every child saved under the signed-in parent's account. */
export const listChildren = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<RemoteChild[]> => {
    const { data, error } = await context.supabase
      .from("child_profiles")
      .select("id, name, age, outfit, avatar_bg, data, updated_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: true });

    if (error) throw error;

    return (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      age: row.age,
      outfit: row.outfit,
      avatarBg: row.avatar_bg,
      data: JSON.stringify(row.data ?? {}),
      updatedAt: row.updated_at,
    }));
  });

export const upsertChild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => parseChildInput(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("child_profiles").upsert(
      {
        id: data.id,
        user_id: context.userId,
        name: data.name,
        age: data.age,
        ...(data.outfit === undefined ? {} : { outfit: data.outfit }),
        ...(data.avatarBg === undefined ? {} : { avatar_bg: data.avatarBg }),
        data: JSON.parse(data.data) as never,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    if (error) throw error;
    return { ok: true };
  });

export const deleteChild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => parseChildDelete(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("child_profiles")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw error;
    return { ok: true };
  });
