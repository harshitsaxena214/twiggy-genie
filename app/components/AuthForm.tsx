"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { api, errorText } from "./api";
import { ProfileFields, readProfile } from "./ProfileFields";

export function AuthForm() {
  const router = useRouter();
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const login = { email: form.get("email"), password: form.get("password") };
    setBusy(true);
    setError("");
    try {
      if (isNew) await api("/api/auth/signup", "POST", { ...login, profile: readProfile(form) });
      else await api("/api/auth/login", "POST", login);
      router.refresh();
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <h1>Twiggy Genie</h1>
      <p>
        Tell Genie what you feel like eating. It checks your diet, allergies and budget, and orders only after you say
        yes.
      </p>
      <form onSubmit={submit} className="card">
        <label>
          Email
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Password{isNew && " (at least 8 characters)"}
          <input
            name="password"
            type="password"
            required
            minLength={isNew ? 8 : 1}
            autoComplete={isNew ? "new-password" : "current-password"}
          />
        </label>
        {isNew && <ProfileFields />}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {isNew ? "Create account" : "Log in"}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setIsNew(!isNew);
            setError("");
          }}
        >
          {isNew ? "I already have an account" : "New here? Create an account"}
        </button>
      </form>
    </main>
  );
}
