import { NextResponse } from "next/server";

export function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json({ error: message, reason: message, code }, { status });
}

export function supabaseErrorStatus(code?: string) {
  if (code === "42501") return 403;
  if (code === "P0002") return 404;
  if (code === "22023") return 422;
  if (code === "P0001") return 409;
  return 400;
}

export function rpcError(error: { message: string; code?: string } | null) {
  if (!error) return null;
  return jsonError(error.message, supabaseErrorStatus(error.code), error.code);
}

export function requireAdmin(role: string) {
  return role === "admin" ? null : jsonError("Only the admin can perform this action.", 403, "forbidden");
}
