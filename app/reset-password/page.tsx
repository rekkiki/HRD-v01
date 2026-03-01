"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { supabaseClient } from "../../lib/supabaseClient";

type AlertState = {
  type: "error" | "success";
  text: string;
} | null;

export default function ResetPasswordPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [alert, setAlert] = useState<AlertState>(null);

  useEffect(() => {
    const syncRecoveryState = async () => {
      const {
        data: { session },
      } = await supabaseClient.auth.getSession();

      if (session) {
        setIsRecoveryMode(true);
      }
    };

    syncRecoveryState();

    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange(
      (event: AuthChangeEvent, session: Session | null) => {
        if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) {
          setIsRecoveryMode(true);
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);
    setIsLoading(true);

    const redirectTo = `${window.location.origin}/reset-password`;

    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo,
    });

    if (error) {
      setAlert({ type: "error", text: error.message });
      setIsLoading(false);
      return;
    }

    setAlert({
      type: "success",
      text: "Password reset link sent. Check your email inbox.",
    });
    setIsLoading(false);
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);

    if (!newPassword || newPassword.length < 8) {
      setAlert({
        type: "error",
        text: "Password must be at least 8 characters long.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setAlert({ type: "error", text: "Passwords do not match." });
      return;
    }

    setIsLoading(true);

    const { error } = await supabaseClient.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      setAlert({ type: "error", text: error.message });
      setIsLoading(false);
      return;
    }

    setAlert({ type: "success", text: "Password updated successfully." });
    setIsLoading(false);

    setTimeout(() => {
      router.replace("/admin");
      router.refresh();
    }, 700);
  };

  return (
    <main className="min-h-screen bg-white text-black px-6 flex items-center justify-center">
      <section className="w-full max-w-md border border-black/20 p-8 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-3xl font-serif font-bold tracking-tight">Reset Password</h1>
          <p className="text-sm text-black/70">
            {isRecoveryMode
              ? "Set your new password below."
              : "Request a password reset link by email."}
          </p>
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

        {!isRecoveryMode ? (
          <form onSubmit={handleRequestReset} className="space-y-4">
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

            <button
              type="submit"
              disabled={isLoading}
              className="w-full border border-black bg-black text-white px-4 py-2 font-semibold hover:bg-white hover:text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? "Sending..." : "Send Reset Email"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="new-password">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black"
                autoComplete="new-password"
                required
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="confirm-password">
                Confirm Password
              </label>
              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black"
                autoComplete="new-password"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full border border-black bg-black text-white px-4 py-2 font-semibold hover:bg-white hover:text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? "Updating..." : "Update Password"}
            </button>
          </form>
        )}

        <div className="text-center">
          <Link href="/login" className="text-sm underline underline-offset-2 hover:opacity-70">
            Back to login
          </Link>
        </div>
      </section>
    </main>
  );
}
