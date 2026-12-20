import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Login } from "@/components/Account";

export const dynamic = "force-dynamic";
export default async function Page() {
  const configured = Boolean(
    process.env.AUTH_DISCORD_ID && process.env.AUTH_DISCORD_SECRET && process.env.AUTH_SECRET,
  );
  if (configured && (await auth())?.user) redirect("/dashboard");
  return <Login configured={configured} />;
}
