const commands = {
  ping: "Bot の応答速度を表示します",
  help: "このサーバーで使えるコマンドを表示します",
  serverinfo: "サーバー名とメンバー数を表示します",
};
function answer(name, guild, config) {
  if (name === "ping")
    return guild.client.ws.ping < 0 ? "応答速度を測定中です。" : "Pong! " + guild.client.ws.ping + " ms";
  if (name === "serverinfo") return guild.name + " ｜ " + guild.memberCount + " 人";
  return Object.entries(commands)
    .filter(([key]) => config[key])
    .map(([key, description]) => "/" + key + "　" + description)
    .join("\n");
}
module.exports = { commands, answer };
