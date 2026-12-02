"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

/**
 * A member's profile photo that opens full-screen on click. Used on the admin
 * member account page (beside the title and in the account card).
 */
export function MemberPhoto({ src, name, className }: { src: string; name: string; className: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open ]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`View ${name}'s photo full screen`} className="shrink-0 cursor-zoom-in">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={name} className={className} />
      </button>
      {open ? (
        <div
          className="fixed inset-0 z-[80] grid place-items-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${name}'s photo`}
          onClick={() => setOpen(false)}
        >
          <button
            type="button"
            aria-label="Close"
            onClick={() => setOpen(false)}
            className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={name} className="max-h-[90vh] max-w-[92vw] rounded-2xl object-contain" />
          <p className="absolute bottom-5 left-1/2 -translate-x-1/2 text-sm font-semibold text-white/90">{name}</p>
        </div>
      ) : null}
    </>
  );
}
