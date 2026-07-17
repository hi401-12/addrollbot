const express = require("express");

module.exports = (client) => {

  const app = express();

  app.get("/", (req, res) => {

    const guilds = client.guilds.cache.map(guild => `
      <li>${guild.name}</li>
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