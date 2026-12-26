import { z } from "zod";

export const id = z.string().regex(/^[1-9][0-9]{16,19}$/);
export const design = z.strictObject({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(1000),
  color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  button: z.string().trim().min(1).max(40),
  style: z.enum(["green", "blue", "gray", "red"]),
});
export const change = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("organizers"),
    roleIds: z.array(id).max(250).refine((ids) => new Set(ids).size === ids.length),
  }),
  z.strictObject({
    kind: z.literal("command"),
    name: z.enum(["ping", "help", "serverinfo"]),
    value: z.boolean(),
  }),
  z.strictObject({ kind: z.literal("enabled"), value: z.boolean() }),
  z.strictObject({ kind: z.literal("create"), channelId: id, design }),
  z.strictObject({ kind: z.literal("import"), channelId: id, messageId: id, design }),
  z.strictObject({ kind: z.literal("edit"), messageId: id, design }),
  z.strictObject({ kind: z.literal("delete"), messageId: id }),
  z.strictObject({ kind: z.literal("approve"), roleId: id }),
]);
export const defaultDesign = {
  title: "学年ロールを選択",
  description: "自分の回生を3桁で選んでください。\n例：132回生 → 1 / 3 / 2",
  color: "#8066ff",
  button: "決定",
  style: "green",
};
