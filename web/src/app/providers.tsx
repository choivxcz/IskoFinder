"use client";
import "@/lib/motion";
import { AuthProvider } from "@/lib/auth";
import { ToastProvider } from "@/components/Toast";

export default function Providers({ children }: { children: React.ReactNode }) {
  return <AuthProvider><ToastProvider>{children}</ToastProvider></AuthProvider>;
}
