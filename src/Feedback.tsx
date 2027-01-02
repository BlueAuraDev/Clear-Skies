import { FeedbackUpdates } from "./FeedbackUpdates";
import { useRef, useState } from "react";
import { imageBytes, maxImages } from "../shared/feedback.mjs";

async function prepareScreenshot(file: File) {
  if (file.size > 20 * 1024 * 1024)
    throw Error("This image is too large. Choose a screenshot under 20 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw Error(
        "This image could not be opened. Choose a PNG or JPEG screenshot.",
      );
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context)
      throw Error("Your browser could not prepare this screenshot.");
    let scale = Math.min(
      1,
      1800 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    while (scale * Math.max(image.naturalWidth, image.naturalHeight) >= 1) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.84);
      if (!data.startsWith("data:image/jpeg;base64,"))
        throw Error("Your browser could not prepare this screenshot.");
      if (data.length - 23 <= 4 * Math.floor(imageBytes / 3)) return data;
      scale *= 0.8;
    }
    throw Error("Choose a smaller screenshot.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function Feedback({ management = false }: { management?: boolean }) {
  const [category, setCategory] = useState(management ? "improvement" : "bug"),
    [message, setMessage] = useState(""),
    [images, setImages] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false),
    [sending, setSending] = useState(false),
    [error, setError] = useState(""),
    [receipt, setReceipt] = useState("");
  const id = useRef(""),
    pending = preparing || sending;
  function changed() {
    id.current = "";
    setError("");
  }
  async function attach(files: File[]) {
    if (!files.length) return;
    changed();
    if (files.length + images.length > maxImages) {
      setError("Choose up to three screenshots in total.");
      return;
    }
    setPreparing(true);
    try {
      const batch: string[] = [];
      for (const file of files) batch.push(await prepareScreenshot(file));
      setImages((prev) => [...prev, ...batch]);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not attach this screenshot.",
      );
    } finally {
      setPreparing(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !message.trim()) return;
    setSending(true);
    setError("");
    try {
      id.current ||= crypto.randomUUID();
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: id.current,
          category,
          message:
            (management ? "Management feedback · " : "") + message.trim(),
          images,
        }),
      });
      if (!res.ok)
        throw Error(
          res.status === 429
            ? "Please wait a minute and try again."
            : res.status === 413
              ? "Your screenshots are too large. Remove one and try again."
              : "Could not confirm delivery. Your feedback is still here. Try again.",
        );
      const answer = await res.json();
      if (answer.id !== id.current)
        throw Error("Could not confirm delivery. Try again.");
      setReceipt(answer.id);
      setImages([]);
      setMessage("");
      id.current = "";
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Could not reach Clear Skies. Check your connection and try again."
          : e instanceof Error
            ? e.message
            : "Could not send feedback.",
      );
    } finally {
      setSending(false);
    }
  }
  return (
    <section className="feedback-page" aria-labelledby="feedback-title">
      <div className="directory-heading">
        <h1 id="feedback-title" tabIndex={-1}>
          {management ? "Management feedback" : "Feedback"}
        </h1>
        <p>Report a bug or suggest an improvement to Clear Skies. Your feedback and optional screenshots are private. You receive a reference to check the acknowledgement and outcome; this is not a support conversation. Reviews take time.</p>
        <p><a href="#help">All help options</a> · <a href="#support">Ask a question or clarify an update in a private support chat</a></p>
      </div>
      {receipt ? (
        <div className="places-panel feedback-receipt" role="status">
          <h2>Feedback received</h2>
          <p>
            Thank you for contributing. We’ve received your feedback. Come back
            to this page for the team’s decision and the reason.
          </p>
          <small>
            Keep this private reference to check your update on another device.
            Reference {receipt}
          </small>
          <button
            className="pin"
            onClick={() => {
              setReceipt("");
              setCategory("bug");
            }}
          >
            Send more feedback
          </button>
        </div>
      ) : (
        <form className="places-panel feedback-form" onSubmit={submit}>
          <fieldset disabled={pending}>
            <legend>What would you like to share?</legend>
            <div className="impact-options">
              {[
                ["bug", "Bug or defect"],
                ["improvement", "Improvement"],
              ].map(([v, label]) => (
                <label key={v}>
                  <input
                    type="radio"
                    name="feedback-type"
                    checked={category === v}
                    onChange={() => {
                      changed();
                      setCategory(v);
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="provider-field">
            {category === "bug"
              ? "What went wrong?"
              : "What would you improve?"}
            <textarea
              required
              maxLength={management ? 1950 : 2000}
              rows={4}
              value={message}
              disabled={sending}
              onChange={(e) => {
                changed();
                setMessage(e.target.value);
              }}
              placeholder={
                category === "bug"
                  ? "Which page were you on, and what happened?"
                  : "What would make Clear Skies more useful?"
              }
            />
          </label>
          <div>
            <label htmlFor="feedback-files" className="feedback-file-label">
              Screenshots (optional)
            </label>
            <p id="feedback-image-help">
              Choose up to three screenshots from Photos or Files. Crop out any
              personal details first.
            </p>
            <span className="feedback-picker">
              <span aria-hidden="true">Add screenshots</span>
              <input
                id="feedback-files"
                aria-describedby="feedback-image-help"
                type="file"
                accept="image/*"
                multiple
                disabled={pending || images.length >= maxImages}
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = "";
                  void attach(files);
                }}
              />
            </span>
            <small className="feedback-count" aria-live="polite">
              {images.length} of {maxImages} attached
            </small>
          </div>
          {preparing && <p role="status">Preparing screenshots…</p>}
          {images.length > 0 && (
            <ul className="feedback-previews">
              {images.map((src, i) => (
                <li key={i}>
                  <img src={src} alt={"Screenshot " + (i + 1) + " preview"} />
                  <button
                    type="button"
                    className="text-button"
                    disabled={pending}
                    onClick={() => {
                      changed();
                      setImages(images.filter((_, n) => n !== i));
                    }}
                  >
                    Remove screenshot {i + 1}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <small>
            Only Clear Skies admins can read your feedback and screenshots.
          </small>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={pending || !message.trim()}>
            {sending ? "Sending…" : "Send feedback"}
          </button>
        </form>
      )}
      <FeedbackUpdates receipt={receipt} />
    </section>
  );
}
