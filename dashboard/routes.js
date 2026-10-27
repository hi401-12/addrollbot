const { ChannelType } = require("discord.js");

const express = require("express");

const createRoleMenu =
  require("../utils/createRoleMenu");

module.exports = (client) => {

  const app = express();

  app.use(express.urlencoded({
    extended: true
  }));

  // トップページ
  app.get("/", (req, res) => {

    const guilds = client.guilds.cache.map(guild => `
      <li>
        <a href="/guild/${guild.id}">
          ${guild.name}
        </a>
      </li>
    `).join("");

    res.send(`
      <html>
        <body>
          <h1>Additional role bot dashboard</h1>

          <h2>参加サーバー</h2>

          <ul>
            ${guilds}
          </ul>

        </body>
      </html>
    `);
  });

  // サーバー詳細ページ
  app.get("/guild/:guildId", (req, res) => {

    const guild =
      client.guilds.cache.get(
        req.params.guildId
      );

    if (!guild) {
      return res.send("サーバーが見つかりません");
    }

    const channels = guild.channels.cache
      .filter(channel =>
        channel.type === ChannelType.GuildText
      )
      .map(channel => `
          <li>
            <a href="/guild/${guild.id}/channel/${channel.id}">
              ${channel.name}
            </a>
          </li>
      `)
      .join("");

    res.send(`
      <html>
        <body>

          <h1>${guild.name}</h1>

          <h2>チャンネル一覧</h2>

          <ul>
            ${channels}
          </ul>

          <a href="/">
            戻る
          </a>

        </body>
      </html>
    `);
  });

  app.get(
  "/guild/:guildId/channel/:channelId",
  (req, res) => {

    const guild =
      client.guilds.cache.get(
        req.params.guildId
      );

        if (!guild) {
            return res.send("サーバーが見つかりません");
        }

        const channel =
          guild.channels.cache.get(
            req.params.channelId
          );

        if (!channel) {
          return res.send("チャンネルが見つかりません");
        }

        res.send(`
          <html>
            <body>

              <h1>${guild.name}</h1>

              <h2>#${channel.name}</h2>

              <p>
                このチャンネルに
                パネルを設置しますか？
              </p>

              <form
               action="/install"
               method="post"
              >
                <input
                    type="hidden"
                    name="guildId"
                    value="${guild.id}"
                >

                <input
                    type="hidden"
                    name="channelId"
                    value="${channel.id}"
                >

                <button type="submit">
                    設置
                </button>
              </form>

              <br><br>

              <a href="/guild/${guild.id}">
                戻る
              </a>

            </body>
          </html>
        `);

      }
    );
  
  app.post("/install", async (req, res) => {

    try {

        const {
          guildId,
          channelId
        } = req.body;

        const channel =
          await client.channels.fetch(
            channelId
          );
        
        const messages = await channel.messages.fetch({
          limit: 50
        });

        const existingPanel = messages.find(msg =>
          msg.author.id === client.user.id &&
          msg.embeds.length > 0 &&
          msg.embeds[0].title === "🪪 ロール付与"
        );

        if (existingPanel) {
          return res.send(`
            <h1>設置済み</h1>
            <p>このチャンネルには既にパネルがあります。</p>
          `);
        }
        
        await createRoleMenu(channel);

        res.send(`
          <h1>成功</h1>

          <p>
            パネルを設置しました
          </p>
        `);

    } catch (error) {

        console.error(error);

        res.send(`
          <h1>エラー</h1>

          <pre>
  ${error}
          </pre>
        `);

    }

  });

  app.listen(process.env.PORT || 3000, () => {
    console.log("Dashboard server started");
  });
  
};