import { redirect, notFound } from "next/navigation";
import { auth } from "@/auth";
import { id } from "@/lib/contracts.mjs";
import Dashboard from "@/components/Dashboard";

export default async function Page({ params }: { params: Promise<{ guildId: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/");
  const { guildId } = await params;
  if (!id.safeParse(guildId).success) notFound();
  return <Dashboard key={guildId} guildId={guildId} user={session.user.name || "Discord"} />;
}
