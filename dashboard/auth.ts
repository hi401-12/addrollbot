import NextAuth from "next-auth";
import Discord from "next-auth/providers/discord";

export const { handlers, auth } = NextAuth({
  providers: [
    Discord({
      issuer: "https://discord.com",
      authorization: { params: { scope: "identify guilds" } },
      checks: ["state", "pkce"],
    }),
  ],
  session: { strategy: "jwt", maxAge: 8 * 3600 },
  callbacks: {
    jwt({ token, account }) {
      if (account) {
        token.discordId = account.providerAccountId;
        token.access = account.access_token;
        token.until = Math.min(account.expires_at ?? Infinity, Date.now() / 1000 + 8 * 3600);
      }
      return token;
    },
    session({ session }) {
      return { expires: session.expires, user: { name: session.user.name, image: session.user.image } };
    },
  },
  logger: {
    error(error) {
      console.error("Authentication failed:", error.name);
    },
  },
});
