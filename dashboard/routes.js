const express = require("express");

module.exports = (client) => {

  const app = express();

  app.get("/", (req, res) => {

    app.get("/guild/:guildId", (req, res) => {

      const guild =
        client.guilds.cache.get(
          req.params.guildId
        );

      if (!guild) {
        return res.send("サーバーが見つかりません");
      }

    res.send(`
        <html>
          <body>
            <h1>${guild.name}</h1>

            <p>
             次はチャンネル一覧を表示します
            </p>

            <a href="/">
              戻る
            </a>

          </body>
        </html>
    `);

    });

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
          <h1>Additional roll bot dashboard</h1>

          <h2>参加サーバー</h2>

          <ul>
            ${guilds}
          </ul>

        </body>
      </html>
    `);
  });

  app.listen(process.env.PORT || 3000, () => {
    console.log("Dashboard server started");
  });

};