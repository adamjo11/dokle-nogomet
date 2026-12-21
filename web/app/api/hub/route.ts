import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { hubStatus } from "@/lib/hub";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const me = await getUser(false); // posjet početnoj ne stvara gosta
    return NextResponse.json(await hubStatus(me?.id ?? null));
  } catch (e) {
    console.error("hub:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "nedostupno" }, { status: 500 });
  }
}
