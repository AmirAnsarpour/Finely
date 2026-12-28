import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth-form";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function SignupPage() {
  await connection(); // reading a session looks at the clock
  const { data } = await (await createClient()).auth.getUser();
  if (data.user) redirect("/app");
  return <AuthForm mode="signup" />;
}
