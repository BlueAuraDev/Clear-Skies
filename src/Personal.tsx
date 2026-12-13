import { useEffect, useRef, useState } from "react";
import { appearsOnList } from "./password";
export function Personal() {
  const input = useRef<HTMLInputElement>(null),
    active = useRef<AbortController | null>(null);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );
  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (!input.current?.value || busy) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setMessage("Checking the public list…");
    const promise = appearsOnList(input.current.value, controller.signal);
    input.current.value = "";
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const seen = await promise;
      if (!controller.signal.aborted)
        setMessage(
          seen
            ? "This password appears on a known public list. It may be worth changing anywhere you use it."
            : "This password was not found on the known public list. A different password for each account is still a good idea.",
        );
    } catch {
      if (input.current)
        setMessage("The check could not finish. Try again later.");
    } finally {
      clearTimeout(timeout);
      if (input.current) setBusy(false);
    }
  }
  return (
    <>
      <h2 id="dialog-title">Am I affected?</h2>
      <p className="guide-intro">
        These free checks cover known public lists only. They cannot tell you
        whether a particular report affects you.
      </p>
      <section>
        <h3>Check your email</h3>
        <p>
          Enter your address on the checking site. Clear Skies never receives
          it.
        </p>
        <div className="tool-links">
          <a
            className="out"
            href="https://haveibeenpwned.com/"
            target="_blank"
            rel="noreferrer"
          >
            Have I Been Pwned ↗
          </a>
          <a
            className="out"
            href="https://monitor.mozilla.org/"
            target="_blank"
            rel="noreferrer"
          >
            Mozilla Monitor ↗
          </a>
        </div>
      </section>
      <section>
        <h3>Check a password</h3>
        <p>
          Your device sends five characters of a scrambled value to Pwned
          Passwords. The full value and your password stay on this device.
        </p>
        <form onSubmit={check}>
          <label htmlFor="pw">Password to check</label>
          <input
            id="pw"
            type="password"
            ref={input}
            autoComplete="off"
            spellCheck={false}
            required
            disabled={busy}
          />
          <button className="primary" disabled={busy}>
            Check this password
          </button>
        </form>
        <p role="status">{message}</p>
      </section>
      <p className="fine">
        Clear Skies stores neither your password nor your email.
      </p>
    </>
  );
}
