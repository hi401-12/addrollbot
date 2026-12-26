import { z } from "zod";
import { id } from "./contracts.mjs";

export const attendanceDay = z.iso.date();
// An empty string records a known absence. Older rows have no nickname snapshot.
export function nicknameLabel(row) {
  if (!row?.userId) return "未連携";
  if (row.serverNickname == null) return "未取得";
  return row.serverNickname || "未設定";
}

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
  z.strictObject({ kind: z.literal("reminder"), enabled: z.boolean() }),
  z.strictObject({ kind: z.literal("add"), ...fields }),
  z.strictObject({ kind: z.literal("edit"), previous, ...fields, newDay: attendanceDay }),
  z.strictObject({ kind: z.literal("cancel"), previous }),
]);

// The annual request carries the year shown in the dashboard, so a page left
// open across April 1 cannot silently download a different year's data.
export const attendanceExport = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("daily"), day: attendanceDay }),
  z.strictObject({ scope: z.literal("annual"), year: z.string().regex(/^[0-9]{4}$/) }),
]);
export const excelType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export function exportFilename(report) {
  return report.scope === "daily"
    ? "attendance-" + report.day + ".xlsx"
    : "attendance-FY" + report.year + ".xlsx";
}
