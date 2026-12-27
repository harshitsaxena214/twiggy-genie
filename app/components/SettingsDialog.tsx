"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, errorText, type Profile } from "./api";
import { ProfileFields, readProfile } from "./ProfileFields";

export function SettingsDialog({
  profile,
  onClose,
  onSaved,
}: {
  profile: Profile;
  onClose: () => void;
  onSaved: (profile: Profile) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function attempt(work: () => Promise<void>) {
    setError("");
    try {
      await work();
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = readProfile(new FormData(event.currentTarget));
    void attempt(async () => onSaved(await api<Profile>("/api/profile", "PUT", input)));
  }

  const createToken = () => attempt(async () => setToken((await api<{ token: string }>("/api/tokens", "POST")).token));

  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Profile and connections">
      <form onSubmit={save}>
        <h2>Your profile</h2>
        <ProfileFields profile={profile} />
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="row">
          <button type="submit" className="primary">
            Save
          </button>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </form>
      <section>
        <h2>Order from Claude or Cursor</h2>
        <p className="muted">
          Add this address as an MCP server and send the token as a bearer token. The token is shown once and lasts 30
          days.
        </p>
        <code className="block">{window.location.origin}/mcp</code>
        {token ? (
          <code className="block">{token}</code>
        ) : (
          <button type="button" onClick={createToken}>
            Create a token
          </button>
        )}
      </section>
    </dialog>
  );
}
