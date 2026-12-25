"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/cn";

/** Reads/writes a single URL query param (server components re-render with the new value). */
export function useQueryParam() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value === null || value === "" || value === "all") next.delete(key);
    else next.set(key, value);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
}

export function FilterSelect({
  param,
  label,
  value,
  options,
  className,
  bare = false,
  large = false,
}: {
  param: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  className?: string;
  bare?: boolean;
  large?: boolean;
}) {
  const set = useQueryParam();
  return (
    <div className={className}>
      <label className={bare ? "sr-only" : "field-label"} htmlFor={`f-${param}`}>{label}</label>
      <select id={`f-${param}`} className={bare ? (large ? "h-14 w-full rounded-full border border-line bg-rice px-5 text-base font-medium text-ink" : "h-11 w-full rounded-full border border-line bg-rice px-3 text-sm font-medium text-ink") : "input"} value={value} onChange={(e) => set(param, e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

export type BalanceFilter = "all" | "due" | "credit" | "zero";

/** Account-balance filter as a row of tinted pills side by side (All / Due / Credit / Zero), URL-driven via ?balance=. */
export function BalancePills({ value, counts }: { value: BalanceFilter; counts?: Record<BalanceFilter, number> }) {
  const set = useQueryParam();
  const pills: { value: BalanceFilter; label: string; idle: string; active: string }[] = [
    { value: "all", label: "All", idle: "bg-ink/[0.06] text-ink dark:bg-white/10", active: "bg-[#5B4CF5] text-white" },
    { value: "due", label: "Due", idle: "bg-[#FDE8E8] text-[#E03131]", active: "bg-[#E03131] text-white" },
    { value: "credit", label: "Credit", idle: "bg-[#DFF5EE] text-[#0B7A6E]", active: "bg-[#0F9B8E] text-white" },
    { value: "zero", label: "Zero", idle: "bg-rice text-ink-muted ring-1 ring-line", active: "bg-[#0B0B0F] text-white ring-1 ring-line" },
  ];
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-ink-muted">Balance Status</p>
      <div role="group" aria-label="Account balance" className="flex gap-2">
        {pills.map((p) => {
          const isActive = value === p.value;
          const count = counts?.[p.value];
          return (
            <button
              key={p.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => set("balance", p.value)}
              className={cn("flex h-12 flex-1 flex-col items-center justify-center rounded-2xl leading-tight transition", isActive ? p.active : p.idle)}
            >
              <span className="text-[15px] font-semibold">{p.label}</span>
              {count !== undefined ? <span className={cn("tnum text-xs font-medium", isActive ? "text-white/85" : "opacity-70")}>({count})</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FilterDate({ param, label, value, className, bare = false }: { param: string; label: string; value: string; className?: string; bare?: boolean }) {
  const set = useQueryParam();
  return (
    <div className={className}>
      <label className={bare ? "sr-only" : "field-label"} htmlFor={`f-${param}`}>{label}</label>
      <input id={`f-${param}`} type="date" className={bare ? "h-11 w-full rounded-full border border-line bg-rice px-3 text-sm font-medium text-ink" : "input"} value={value} onChange={(e) => e.target.value && set(param, e.target.value)} />
    </div>
  );
}

export function FilterSearch({ param, label, value, placeholder, className, bare = false, large = false }: { param: string; label: string; value: string; placeholder: string; className?: string; bare?: boolean; large?: boolean }) {
  const set = useQueryParam();
  const [text, setText] = useState(value);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => set(param, text.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <div className={className}>
      <label className={bare ? "sr-only" : "field-label"} htmlFor={`f-${param}`}>{label}</label>
      <div className="relative">
        {bare ? <Search className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-muted", large ? "left-4 h-5 w-5" : "left-3 h-4 w-4")} /> : null}
        <input id={`f-${param}`} className={bare ? (large ? "h-14 w-full rounded-full border border-line bg-rice pl-12 pr-4 text-base text-ink placeholder:text-xs placeholder:tracking-[-0.01em]" : "h-11 w-full rounded-full border border-line bg-rice pl-10 pr-4 text-sm text-ink") : "input"} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
    </div>
  );
}

/** Round search control for the phone orders bar. Writes the same `q` param as FilterSearch. */
export function OrderSearchButton() {
  const params = useSearchParams();
  const set = useQueryParam();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(params.get("q") ?? "");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => set("q", text.trim() || null), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Search orders"
        aria-expanded={open}
        className="grid h-10 w-10 place-items-center rounded-full bg-rice ring-1 ring-line"
        onClick={() => setOpen((v) => !v)}
      >
        <Search className="h-4 w-4" />
      </button>
      {open ? (
        <input
          autoFocus
          aria-label="Search orders"
          className="absolute right-0 top-12 z-40 w-56 rounded-full border border-line bg-rice px-4 py-2 text-sm text-ink shadow-lg"
          placeholder="Search orders"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      ) : null}
    </div>
  );
}
