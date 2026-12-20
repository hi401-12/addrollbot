import type { z } from "zod";
import type { design, change } from "./contracts.mjs";

export type Design = z.infer<typeof design>;
export type Change = z.infer<typeof change>;
export type Save = (op: Change) => Promise<boolean>;
export type Status = { ready: boolean; ping: number | null; count: number | null; since: number | null };
export type Entry = { id: number; actor: string; action: string; createdAt: string };
export type Server = { id: string; name: string; members: number; icon: string | null };
export type Guild = {
  id: string;
  name: string;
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
