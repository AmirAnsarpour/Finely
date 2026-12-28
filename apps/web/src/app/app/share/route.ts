import { baseOf } from "@/lib/safe-next";
/** Where a message shared from the phone arrives if the service worker is not running yet. Its text is not read here: a bank message must not reach a server. */
export function POST(request: Request) { return Response.redirect(new URL("/app?new=1", baseOf(request)), 303); }
