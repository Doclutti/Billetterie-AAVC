// src/app/api/scanner/auth/me/route.js
import { NextResponse } from "next/server";
import { requireScanner } from "@/lib/scannerAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireScanner();
  if (error) return error;
  return NextResponse.json({ user });
}
