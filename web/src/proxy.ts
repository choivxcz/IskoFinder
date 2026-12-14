import { NextResponse, type NextRequest } from "next/server";

// /api/* goes to the FastAPI app on this same origin, so the session cookie stays first-party.
const API_URL = (process.env.API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
// Shared with the API (PROXY_SECRET there too): it lets the API trust X-Client-IP for per-visitor rate limits.
const SECRET = process.env.PROXY_SECRET ?? "";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  // Vercel sets x-forwarded-for from the real connection; the first entry is the visitor.
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "";
  headers.delete("x-client-ip");
  headers.delete("x-proxy-secret");
  if (SECRET && ip) {
    headers.set("x-client-ip", ip);
    headers.set("x-proxy-secret", SECRET);
  }
  const url = new URL(request.nextUrl.pathname + request.nextUrl.search, API_URL);
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = { matcher: "/api/:path*" };
