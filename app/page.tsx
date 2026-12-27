import { getDb } from "@/lib/db/client";
import { loadChat } from "@/lib/genie/chat-store";
import { sessionUser } from "@/lib/http";
import { getProfile, profileView } from "@/lib/profile";
import { AuthForm } from "./components/AuthForm";
import { ChatApp } from "./components/ChatApp";
import { indianHour, suggestionsAt } from "./components/suggestions";

export const dynamic = "force-dynamic";

export default async function Home() {
  const db = await getDb();
  const userId = await sessionUser(db);
  if (!userId) return <AuthForm />;
  const [profile, chat] = await Promise.all([getProfile(db, userId), loadChat(db, userId)]);
  return (
    <ChatApp
      key={userId}
      initialMessages={chat.messages}
      initialProfile={profileView(profile)}
      suggestions={suggestionsAt(indianHour())}
    />
  );
}
