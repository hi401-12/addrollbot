const { PermissionFlagsBits: P, ChannelType } = require("discord.js");

class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function check(ok, message, status = 400) {
  if (!ok) throw new Problem(status, message);
}
const busy = new Set();
async function lock(key, task) {
  check(!busy.has(key), "処理中です。少し待ってから再度お試しください。", 409);
  busy.add(key);
  try {
    return await task();
  } finally {
    busy.delete(key);
  }
}
function canPost(channel, me) {
  return (
    channel?.type === ChannelType.GuildText &&
    channel.permissionsFor(me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory])
  );
}
function safeRole(role) {
  return (
    !!role &&
    /^\d{3}回生$/.test(role.name) &&
    !role.managed &&
    role.editable &&
    role.permissions.bitfield === 0n
  );
}
function limiter(max, windowMs) {
  const buckets = new Map();
  return (key) => {
    const now = Date.now();
    if (buckets.size >= 5000) {
      for (const [id, value] of buckets) if (value.until <= now) buckets.delete(id);
      if (!buckets.has(key) && buckets.size >= 5000) return false;
    }
    let item = buckets.get(key);
    if (!item || item.until <= now) {
      item = { count: 0, until: now + windowMs };
      buckets.set(key, item);
    }
    return ++item.count <= max;
  };
}
module.exports = { Problem, check, lock, canPost, safeRole, limiter };
