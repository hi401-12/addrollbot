import { z } from "zod";
import { id } from "./contracts.mjs";

export const attendanceDay = z.iso.date();
export function normalizeStudent(value) {
  return value.trim().replace(/[０-９]/g, (ch) => String(ch.charCodeAt(0) - 0xff10));
}
const fields = {
  studentNumber: z
    .string()
    .max(32)
    .transform(normalizeStudent)
    .pipe(z.string().regex(/^[0-9]{5}$/)),
  userId: id.nullable(),
};
// Reject stale edits if a second organizer has already changed the selected row.
const previous = z.strictObject({ id: z.int().positive(), ...fields });
export const attendanceChange = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("add"), ...fields }),
  z.strictObject({ kind: z.literal("edit"), previous, ...fields, newDay: attendanceDay }),
  z.strictObject({ kind: z.literal("cancel"), previous }),
]);
