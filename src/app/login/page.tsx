import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions/auth";
import { ActionForm } from "@/components/forms";
import { Gate } from "@/components/Gate";
import { currentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  if (await currentUser()) redirect("/");
  const { next } = await searchParams;
  return (
    <Gate>
      <h1>Come on in</h1>
      <ActionForm action={signIn} submit="Sign in" busy="Signing in" buttonClass="btn wide">
        <input type="hidden" name="next" value={typeof next === "string" ? next : ""} />
        <label className="field"><span>Email</span><input name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required /></label>
        <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label>
      </ActionForm>
      <p className="muted small">PRODEAL is private and by invitation. Forgot your password? Ask for a new link.</p>
    </Gate>
  );
}
