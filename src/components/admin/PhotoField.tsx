"use client";

import { useState } from "react";
import { uploadPhoto } from "@/app/actions/admin";
import { Icon } from "../icons";

/** Phone photos are big. Shrinking them here first keeps an upload quick on a weak signal. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error())), "image/jpeg", 0.86));
  } catch {
    return file;
  }
}

export function PhotoField({ initial, name = "image", single }: { initial: string[]; name?: string; single?: boolean }) {
  const [photos, setPhotos] = useState(initial);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const add = async (files: File[]) => {
    setBusy(true); setError("");
    for (const file of files.slice(0, 12)) {
      const form = new FormData();
      const blob = await shrink(file);
      if (blob.size > 3_800_000) { setError("That photo is too large."); continue; }
      form.set("photo", blob, "photo.jpg");
      try {
        const { url, error: problem } = await uploadPhoto(form);
        if (url) setPhotos((p) => (single ? [url] : [...p, url]));
        else setError(problem ?? "");
      } catch { setError("The upload didn't go through. Try again."); }
    }
    setBusy(false);
  };
  return (
    <div className="field">
      <ul className="photos" role="list">
        {photos.map((url, i) => (
          <li key={url}>
            <input type="hidden" name={name} value={url} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="plate"><img src={url} alt={`Photo ${i + 1}`} referrerPolicy="no-referrer" /></div>
            <button type="button" className="off" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(photos.filter((p) => p !== url))}><span><Icon name="close" /></span></button>
          </li>
        ))}
        {(!single || !photos.length) && (
          <li><label className="photo-add"><Icon name="plus" />{busy ? "Adding" : "Add photo"}<input type="file" accept="image/*" multiple={!single} disabled={busy} onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} /></label></li>
        )}
      </ul>
      {error && <p className="notice bad" role="alert">{error}</p>}
    </div>
  );
}
