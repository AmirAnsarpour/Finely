import { redirect } from "next/navigation";

/** The profile is part of the settings page; this keeps old links working. */
export default function ProfilePage() { redirect("/app/settings"); }
