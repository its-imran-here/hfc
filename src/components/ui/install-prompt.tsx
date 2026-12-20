"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { toast } from "sonner";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const KEY = "hfc-install-dismissed-until";

// The browser fires beforeinstallprompt once per page load, so the banner and
// the permanent Profile install button share one captured event.
let deferredEvent: InstallEvent | null = null;
let captureStarted = false;
const listeners = new Set<() => void>();

function ensureCapture() {
  if (captureStarted) return;
  captureStarted = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredEvent = e as InstallEvent;
    listeners.forEach((fn) => fn());
  });
  window.addEventListener("appinstalled", () => {
    deferredEvent = null;
    listeners.forEach((fn) => fn());
  });
  if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }
}

function useInstall() {
  const [, bump] = useState(0);
  const [standalone, setStandalone] = useState(false);
  useEffect(() => {
    ensureCapture();
    setStandalone(window.matchMedia("(display-mode: standalone)").matches);
    const fn = () => bump((n) => n + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  async function install(): Promise<"accepted" | "dismissed" | "unavailable"> {
    if (!deferredEvent) {
      toast.info("Use your browser menu and choose “Add to Home screen” / “Install app”.");
      return "unavailable";
    }
    const evt = deferredEvent;
    deferredEvent = null;
    listeners.forEach((fn) => fn());
    await evt.prompt();
    const choice = await evt.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    return choice.outcome;
  }

  return { standalone, install };
}

/** Compact PWA install banner: one row, floating just above the bottom nav. */
export function InstallPrompt() {
  const [visible, setVisible] = useState(false);
  const pathname = usePathname();
  const { standalone, install } = useInstall();

  useEffect(() => {
    const until = Number(localStorage.getItem(KEY) ?? 0);
    if (Date.now() > until) setVisible(true);
  }, []);

  function dismiss(days: number) {
    localStorage.setItem(KEY, String(Date.now() + days * 86_400_000));
    setVisible(false);
  }

  async function onInstall() {
    const outcome = await install();
    // Accepted retires the banner for a year; cancelling the browser dialog
    // only snoozes it a day. Closing with × hides it for a month — the
    // permanent Install button on the Profile page is always there.
    if (outcome === "accepted") dismiss(365);
    else if (outcome === "dismissed") dismiss(1);
  }

  if (!visible || standalone || pathname === "/") return null;
  return (
    // Above the floating bottom nav (~60px at max(0.75rem, safe-area)); z-20
    // so the member-home checkout pill covers the banner while ordering.
    <div className="fixed inset-x-0 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))_+_5rem)] z-20 flex justify-center px-4 lg:bottom-6">
      <div className="surface-card flex w-full max-w-md items-center gap-2.5 rounded-2xl p-2.5 shadow-2xl">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-leaf/15 text-leaf">
          <Download className="h-4.5 w-4.5" />
        </div>
        <p className="min-w-0 flex-1 truncate text-sm font-bold">Install app</p>
        <button className="btn btn-leaf btn-sm shrink-0" onClick={onInstall}>
          Install
        </button>
        <button aria-label="Dismiss" className="shrink-0 text-ink-muted hover:text-ink" onClick={() => dismiss(30)}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Permanent install entry on the Profile page, so members who closed the
 * banner can still install later. Hidden only when already installed.
 */
export function InstallAppButton() {
  const { standalone, install } = useInstall();
  if (standalone) return null;
  return (
    <div className="surface-card mt-6 flex items-center gap-3 rounded-2xl p-3.5">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-leaf/15 text-leaf">
        <Download className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">Install app</p>
        <p className="mt-0.5 text-xs text-ink-muted">Add HomeFlavour to your home screen for faster access.</p>
      </div>
      <button className="btn btn-leaf btn-sm shrink-0" onClick={() => void install()}>
        Install
      </button>
    </div>
  );
}
