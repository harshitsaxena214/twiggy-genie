import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { sessionUser } from "@/lib/http";
import { AuthForm } from "../components/AuthForm";

export default async function Login({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  if (await sessionUser(await getDb())) redirect("/");
  return (
    <main className="auth">
      <Link href="/" className="home">
        Twiggy Genie
      </Link>
      <AuthForm startNew={(await searchParams).new === "1"} />
    </main>
  );
}
