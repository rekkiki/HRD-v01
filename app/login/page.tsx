"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseClient } from "../../lib/supabaseClient";

type AlertState = {
  type: "error" | "success";
  text: string;
} | null;

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/admin";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [alert, setAlert] = useState<AlertState>(null);

  useEffect(() => {
    const checkSession = async () => {
      const {
        data: { session },
      } = await supabaseClient.auth.getSession();

      if (session) {
        router.replace(nextPath);
      }
    };

    checkSession();
  }, [router, nextPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);
    setIsLoading(true);

    const { error } = await supabaseClient.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setAlert({ type: "error", text: error.message });
      setIsLoading(false);
      return;
    }

    setAlert({ type: "success", text: "Logged in successfully." });
    setIsLoading(false);
    router.replace(nextPath);
    router.refresh();
  };

  return (
    <main className="min-h-screen bg-white text-black px-6 flex items-center justify-center">
      <section className="w-full max-w-md border border-black/20 p-8 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-3xl font-serif font-bold tracking-tight">Admin Login</h1>
          <p className="text-sm text-black/70">Sign in to access the editorial dashboard.</p>
        </div>

        {alert && (
          <div
            className={`border p-3 text-sm ${
              alert.type === "error"
                ? "border-black bg-white text-black"
                : "border-black bg-black text-white"
            }`}
          >
            {alert.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black"
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black"
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full border border-black bg-black text-white px-4 py-2 font-semibold hover:bg-white hover:text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? "Signing in..." : "Login"}
          </button>
        </form>

        <div className="text-center">
          <Link href="/reset-password" className="text-sm underline underline-offset-2 hover:opacity-70">
            Forgot password?
          </Link>
        </div>
      </section>
    </main>
  );
}
