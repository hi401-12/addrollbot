module.exports = (client) => {
  const onReady = () => {
    console.log("Bot起動！", client.user.tag);
  };
  client.once("clientReady", onReady);
  client.once("ready", onReady);
};