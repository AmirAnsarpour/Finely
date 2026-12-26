import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function SignupPage() {
  const { data } = await (await createClient()).auth.getUser();
  if (data.user) redirect("/app");
  return <AuthForm mode="signup" />;
}
