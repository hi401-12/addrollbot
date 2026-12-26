import type { z } from "zod";
import type { attendanceChange, attendanceExport } from "./attendance.mjs";
import type { design, change } from "./contracts.mjs";

export type Design = z.infer<typeof design>;
export type Change = z.infer<typeof change>;
export type Save = (op: Change) => Promise<boolean>;
export type Status = { ready: boolean; ping: number | null; count: number | null; since: number | null };
export type Entry = { id: number; actor: string; action: string; createdAt: string };
export type Server = {
  id: string;
  name: string;
  members: number;
  icon: string | null;
  attendanceOnly: boolean;
};
export type Guild = {
  id: string;
  name: string;
  organizerRoles: { id: string; name: string; selected: boolean }[];
  canViewAttendance: boolean;
  online: number | null;
  memberCount: number;
  channelCount: number;
  roleCount: number;
  canManageRoles: boolean;
  panels: { messageId: string; channelId: string; design: Design }[];
  channels: { id: string; name: string; canPost: boolean }[];
  config: Record<"enabled" | "ping" | "serverinfo" | "help", boolean>;
  history: Entry[];
  candidates: { id: string; name: string; eligible: boolean }[];
};

export type AttendanceExport = z.infer<typeof attendanceExport>;
export type AttendanceChange = z.infer<typeof attendanceChange>;
export type AttendanceRow = {
  id: number;
  studentNumber: string;
  userId: string | null;
  serverNickname: string | null;
  method: "manual" | "code";
  registeredAt: string;
};
export type Roster = {
  reminder: boolean;
  reminderSaved: boolean;
  day: string;
  today: string;
  start: string;
  rows: AttendanceRow[];
  total: number;
  unique: number;
};
