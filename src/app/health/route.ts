import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT_SHA ?? "local";
  return NextResponse.json({
    roll_no: process.env.ROLL_NO ?? "NOT_CONFIGURED",
    problem: 1,
    commit: sha.slice(0, 7),
  });
}
