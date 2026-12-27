import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import qrcode from "qrcode-generator";
import type { Entry } from "./diary";
import { compareProfiles, decodeProfile, encodeProfile } from "./similarity";
import { tasteProfile } from "./taste";

export function Share({ entries }: { entries: Entry[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const image = useMemo(() => {
    if (!link) return "";
    const qr = qrcode(0, "M");
    qr.addData(link);
    qr.make();
    return qr.createDataURL(6, 24);
  }, [link]);

  function show() {
    const url = new URL(location.pathname, location.origin);
    url.hash = "p=" + encodeProfile(tasteProfile(entries));
    setLink(url.href);
    setCopied(false);
    dialog.current?.showModal();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      field.current?.select();
    }
  }
  return (
    <>
      <button onClick={show}>Compare tastes</button>
      <dialog ref={dialog} aria-labelledby="share-title">
        <div class="section-head">
          <h2 id="share-title">Compare tastes</h2>
          <button class="text-button" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p>Ask a friend to scan this with their phone camera or open the link.</p>
        {image && <img class="qr" src={image} alt="Scan to compare film tastes" />}
        <p class="muted">Anyone with the link can read your theme scores and counts. Film titles and notes stay on your device.</p>
        <div class="share-link">
          <input ref={field} readOnly value={link} aria-label="Taste profile link" onFocus={(event) => event.currentTarget.select()} />
          <button class="primary" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
        </div>
      </dialog>
    </>
  );
}

export function Comparison({ entries, snapshot }: { entries: Entry[]; snapshot: string }) {
  const friend = decodeProfile(snapshot);
  // Both phones compare coordinates rounded to the same wire precision.
  const own = decodeProfile(encodeProfile(tasteProfile(entries)))!;
  const match = friend && compareProfiles(own, friend);
  return (
    <section class="notice comparison" aria-label="Taste comparison">
      <a href="#" class="dismiss">Dismiss</a>
      {!friend ? (
        <p>This profile link is invalid or uses a different version.</p>
      ) : match ? (
        <>
          <h2>{match.percent.toFixed(1)}% taste match</h2>
          <p>Compared across {match.common} shared {match.common === 1 ? "theme" : "themes"}.</p>
          {match.shared.length > 0 && <p>You both like {match.shared.slice(0, 3).join(", ")}.</p>}
        </>
      ) : (
        <p>Too little shared taste data. Import your diary or rate more titles to compare.</p>
      )}
    </section>
  );
}

export function useFragment() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return hash;
}
