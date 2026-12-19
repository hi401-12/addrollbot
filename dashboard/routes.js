// Temporary health endpoint while the old admin pages are disabled.
const express = require("express");

module.exports = () => {
  const app = express();
  app.disable("x-powered-by");
  app.get(["/", "/health"], (_req, res) => res.type("text").send("OK"));
  const port = Number(process.env.PORT || process.env.BOT_PORT || 3001);
  const host = process.env.PORT ? "0.0.0.0" : "127.0.0.1";
  return app.listen(port, host);
};
