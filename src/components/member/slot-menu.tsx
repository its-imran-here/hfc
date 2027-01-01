"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Ban,
  Banknote,
  CalendarDays,
  Check,
  CircleAlert,
  Clock,
  MapPin,
  Minus,
  Moon,
  Plus,
  Sun,
  Trash2,
  TriangleAlert,
  UtensilsCrossed,
  Wallet,
  X,
} from "lucide-react";
import { cancelOrderAction, placeOrderAction } from "@/actions/member";
import { EditOrderButton } from "@/components/member/order-editor";
import { useAct } from "@/components/ui/use-act";
import { cn } from "@/lib/cn";
import { orderNumberLabel, statusLabel } from "@/lib/labels";
import { signedTaka, taka } from "@/lib/money";
import { fmtTime } from "@/lib/time";

export type MenuItem = {
  id: string;
  title: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  available: boolean;
  /** Portions left for this dish today; null = unlimited. Shown to members as
   * the availability pill (owner's rule, 2026-12-04). */
  stockLeft: number | null;
};
export type ExistingOrder = {
  id: string;
  number: number;
  slot: "LUNCH" | "DINNER";
  placedAt: string;
  itemsText: string;
  amount: number;
  status: string;
  paymentStatus: string;
  /** Pending and still before cutoff: Edit/Cancel buttons show. */
  editable: boolean;
  /** Estimated Delivery banner for pending orders; delayed = orange + apology. */
  estimatedDelivery: { label: string; delayed: boolean } | null;
};

export type FoodSlot = {
  slot: "LUNCH" | "DINNER";
  cutoff: string;
  open: boolean;
  reason?: string;
  closesLabel: string | null;
  items: MenuItem[];
};

function DishPlaceholder({ compact = false }: { compact?: boolean }) {
  return (
    <div className="absolute inset-0" aria-hidden>
      <div className="absolute inset-0 bg-gradient-to-br from-[#E4E0FF] via-[#F6F6F2] to-[#DDF4F0] dark:from-[#1C1C28] dark:via-[#14141C] dark:to-[#12161A]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_24%_20%,rgba(91,76,245,0.38),transparent_46%),radial-gradient(circle_at_82%_78%,rgba(212,255,58,0.42),transparent_42%),radial-gradient(circle_at_68%_32%,rgba(20,184,166,0.28),transparent_40%)] dark:bg-[radial-gradient(circle_at_24%_20%,rgba(91,76,245,0.32),transparent_48%),radial-gradient(circle_at_84%_80%,rgba(212,255,58,0.14),transparent_42%),radial-gradient(circle_at_68%_32%,rgba(20,184,166,0.18),transparent_40%)]" />
      <div className={cn("absolute inset-0 grid place-items-center text-[#5B4CF5]/50 dark:text-[#C8C2FF]/40", compact ? "" : "pb-14")}>
        <UtensilsCrossed className={compact ? "h-5 w-5" : "h-9 w-9"} strokeWidth={1.4} />
      </div>
    </div>
  );
}

function DishPhoto({ src, alt, sizes, compact = false }: { src: string | null; alt: string; sizes?: string; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <DishPlaceholder compact={compact} />;
  return <Image src={src} alt={alt} fill unoptimized className="object-cover" sizes={sizes} onError={() => setFailed(true)} />;
}

function Stepper({
  qty,
  disabled,
  onQty,
  label,
}: {
  qty: number;
  disabled: boolean;
  onQty: (q: number) => void;
  label: string;
}) {
  return (
    <div className={cn("inline-flex items-center gap-3 rounded-full border border-line px-1.5 py-1", disabled && "opacity-40")}>
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={disabled || qty <= 0}
        onClick={() => onQty(qty - 1)}
        className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="tnum w-4 text-center text-[15px] font-bold">{qty}</span>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        disabled={disabled || qty >= 20}
        onClick={() => onQty(qty + 1)}
        className="grid h-7 w-7 place-items-center rounded-full bg-[#5B4CF5] text-white disabled:opacity-40"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Shown instead of the quantity selector when a dish's stock has run out. */
function UnavailablePill() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.06] px-4 py-2 text-sm font-semibold text-ink-muted dark:bg-white/10">
      <Ban size={15} />
      Unavailable
    </span>
  );
}

const PILL = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold";

/** Availability pill on the price row (owner's colour rule, 2026-12-04):
 * 10 or more left → green "Available: N"; 1–9 → orange "Only N left";
 * 0 → red "Sold Out". Unlimited stock (null) shows no pill. */
function StockPill({ left }: { left: number | null }) {
  if (left === null) return null;
  if (left <= 0)
    return <span className={`${PILL} shrink-0 bg-[#FDECEC] text-[#D92B2B] dark:bg-[#2A1414] dark:text-[#FF8787]`}>Sold Out</span>;
  if (left < 10) return <span className={`${PILL} shrink-0 bg-[#FEF3C7] text-[#B45309] dark:bg-[#2A2008] dark:text-[#FBBF24]`}>Only {left} left</span>;
  return <span className={`${PILL} shrink-0 bg-[#E7F7EE] text-[#1E9E5A] dark:bg-[#0F2A1D] dark:text-[#4ADE80]`}>Available: {left}</span>;
}

function DeliveryPill({ status }: { status: string }) {
  if (status === "DELIVERED")
    return (
      <span className={`${PILL} bg-[#E7F7EE] text-[#1E9E5A] dark:bg-[#0F2A1D] dark:text-[#4ADE80]`}>
        <Check size={13} strokeWidth={3} />
        Delivered
      </span>
    );
  if (status === "PENDING")
    return (
      <span className={`${PILL} bg-[#5B4CF5]/10 text-[#5B4CF5] dark:bg-[#5B4CF5]/20 dark:text-[#C8C2FF]`}>
        <Check size={13} strokeWidth={3} />
        Order received
      </span>
    );
  return <span className={`${PILL} bg-ink/[0.06] text-ink-muted dark:bg-white/10`}>{statusLabel(status)}</span>;
}

function PaymentPill({ status }: { status: string }) {
  if (status === "CASH_PAID")
    return (
      <span className={`${PILL} bg-[#E7F7EE] text-[#1E9E5A] dark:bg-[#0F2A1D] dark:text-[#4ADE80]`}>
        <Banknote size={13} />
        Cash Paid
      </span>
    );
  if (status === "WALLET_CHARGED")
    return (
      <span className={`${PILL} bg-[#5B4CF5]/10 text-[#5B4CF5] dark:bg-[#5B4CF5]/20 dark:text-[#C8C2FF]`}>
        <Wallet size={13} />
        Wallet Charge
      </span>
    );
  return (
    <span className={`${PILL} bg-[#FFF3E0] text-[#E8890C] dark:bg-[#2A1E08] dark:text-[#FFB74D]`}>
      <CircleAlert size={13} />
      Unpaid
    </span>
  );
}

/** Short label for a closed slot's header pill (the full reason sits under it). */
function closedShort(reason?: string) {
  if (!reason) return "Closed";
  if (reason.includes("off")) return "Catering Off";
  if (reason.includes("not offered")) return "Not Offered";
  if (reason.includes("not active")) return "Inactive";
  if (reason.includes("office in Profile")) return "No Office";
  return "Closed";
}

function SlotBox({
  s,
  weekday,
  isStaff,
  cart,
  setQty,
}: {
  s: FoodSlot;
  weekday: number;
  isStaff: boolean;
  cart: Record<string, number>;
  setQty: (id: string, qty: number) => void;
}) {
  const name = s.slot === "LUNCH" ? "Lunch" : "Dinner";
  const Icon = s.slot === "LUNCH" ? Sun : Moon;
  const hasMenu = s.items.length > 0;
  return (
    <section className="rounded-[1.6rem] border border-line bg-rice p-4 shadow-[var(--hfc-card-shadow)] sm:p-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <Icon className="h-6 w-6 text-[#5B4CF5]" strokeWidth={2.2} />
        <h2 className="text-[22px] font-extrabold tracking-tight">{name}</h2>
        <span className="ml-auto">
          {!hasMenu ? (
            <span className={`${PILL} bg-[#FDECEC] text-[12px] text-[#E03131] dark:bg-[#2B1216] dark:text-[#FF7A7A]`}>
              <Ban size={13} />
              No Menu
            </span>
          ) : s.open && s.closesLabel ? (
            <span className={`${PILL} bg-[#E7F7EE] text-[12px] text-[#1E9E5A] dark:bg-[#0F2A1D] dark:text-[#4ADE80]`}>
              <Clock size={13} strokeWidth={2.6} />
              {s.closesLabel}
            </span>
          ) : !s.open ? (
            <span className={`${PILL} bg-ink/[0.06] text-[12px] text-ink-muted dark:bg-white/10`}>{closedShort(s.reason)}</span>
          ) : null}
        </span>
      </div>
      {/* Cutoff/closed information only exists when a menu is set (per design rule). */}
      {hasMenu && !s.open && s.reason ? <p className="mt-1.5 text-sm text-ink-muted">{s.reason}</p> : null}

      {!hasMenu ? (
        <div className="py-5 text-center">
          <p className="text-[15px] text-ink-muted">No {name.toLowerCase()} menu added yet.</p>
          {isStaff ? (
            <Link
              href={`/admin/menu?day=${weekday}&slot=${s.slot}`}
              className="mt-3.5 inline-flex items-center gap-1.5 rounded-full border-2 border-[#5B4CF5]/50 px-5 py-2 text-[15px] font-bold text-[#5B4CF5] transition hover:bg-[#5B4CF5]/5"
            >
              <Plus size={17} strokeWidth={2.6} />
              Add {name} Menu
            </Link>
          ) : null}
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 lg:gap-4">
          {s.items.map((it) => {
            const qty = cart[it.id] ?? 0;
            return (
              <li key={it.id} className="rounded-[1.25rem] border border-line/70 p-2.5">
                <div className="relative aspect-[4/3] overflow-hidden rounded-[0.9rem] bg-[#E7E7E4] dark:bg-[#14141C]">
                  <DishPhoto src={it.imageUrl} alt="" sizes="(min-width:1024px) 280px, 45vw" />
                </div>
                <p className="mt-2.5 line-clamp-2 text-[16px] font-bold leading-snug">{it.title}</p>
                {/* What's served with the dish (ভাত + ভাজি + ভর্তা + ডাল …) — the
                    old website showed this under the title; members order by it. */}
                {it.description ? <p className="mt-1 text-[13px] leading-snug text-ink-muted">{it.description}</p> : null}
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="tnum text-[15px] font-extrabold text-[#5B4CF5]">{taka(it.price)}</p>
                  {/* Stock shows only while ordering is open — Sold Out sits here
                      on the price row (never repeated on the photo), and after
                      cutoff all stock info hides: menu, price, greyed stepper. */}
                  {s.open ? <StockPill left={it.stockLeft} /> : null}
                </div>
                <div className="mt-2">{s.open && !it.available ? <UnavailablePill /> : <Stepper qty={qty} disabled={!s.open} onQty={(q) => setQty(it.id, q)} label={it.title} />}</div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Today's Orders cards. Rendered under the menu on mobile and in the right
 * column under "Your order" on desktop (owner, 2026-12-30). */
function ExistingOrders({
  existing,
  heading,
  pending,
  onCancel,
  className,
}: {
  existing: ExistingOrder[];
  heading: string;
  pending: boolean;
  onCancel: (id: string) => void;
  className?: string;
}) {
  if (!existing.length) return null;
  return (
    <section className={className}>
      <div className="mb-3 flex items-center gap-2 px-0.5">
        <h2 className="text-lg font-extrabold tracking-tight">{heading}</h2>
        <Link href="/app/orders" className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-[#5B4CF5]">
          View All
          <ArrowRight size={15} />
        </Link>
      </div>
      <div className="rounded-[1.6rem] border border-line bg-rice shadow-[var(--hfc-card-shadow)]">
        {existing.map((o, idx) => (
          <div key={o.id} className={cn("px-4 py-4 sm:px-5", idx > 0 && "border-t border-line")}>
            <div className="flex items-center justify-between gap-3">
              <p className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-extrabold",
                    o.slot === "DINNER"
                      ? "bg-[#EFEBFF] text-[#5B4CF5] dark:bg-[#1c1a2e] dark:text-[#B7AEFF]"
                      : "bg-[#E4F5E4] text-[#1E7A34] dark:bg-[#12261A] dark:text-[#69DB7C]",
                  )}
                >
                  {o.slot === "DINNER" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                  {statusLabel(o.slot)}
                </span>
                <span className="truncate text-[16px] font-extrabold">Order {orderNumberLabel(o.number)}</span>
              </p>
              <p className="tnum shrink-0 text-xl font-extrabold">{taka(o.amount)}</p>
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ink-muted">
              <Clock className="h-4 w-4" /> Order Placed at {fmtTime(o.placedAt)}
            </p>
            <p className="mt-1 text-[15px]">{o.itemsText}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <DeliveryPill status={o.status} />
              <PaymentPill status={o.paymentStatus} />
            </div>
            {o.editable ? (
              <div className="mt-3.5 grid grid-cols-2 gap-3 border-t border-line pt-3.5">
                <EditOrderButton orderId={o.id} variant="block" />
                <button
                  type="button"
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#FDECEC] py-3.5 text-[16px] font-bold text-[#E03131] transition hover:bg-[#FBDCDC] disabled:opacity-50 dark:bg-[#2A1414] dark:text-[#FF8787]"
                  disabled={pending}
                  onClick={() => onCancel(o.id)}
                >
                  <Trash2 className="h-[18px] w-[18px]" /> Cancel Order
                </button>
              </div>
            ) : null}
            {o.estimatedDelivery ? (
              <div
                className={cn(
                  "mt-3 rounded-2xl px-3.5 py-2.5",
                  o.estimatedDelivery.delayed ? "bg-[#FFF1E0] dark:bg-[#2A1D0E]" : "bg-[#E4F5E4] dark:bg-[#12261A]",
                )}
              >
                <p
                  className={cn(
                    "flex items-center gap-1.5 text-[15px] font-extrabold",
                    o.estimatedDelivery.delayed ? "text-[#D9480F] dark:text-[#FFA94D]" : "text-[#1E7A34] dark:text-[#69DB7C]",
                  )}
                >
                  <Clock className="h-[18px] w-[18px]" /> Estimated Delivery: {o.estimatedDelivery.label}
                </p>
                {o.estimatedDelivery.delayed ? (
                  <p className="mt-0.5 text-[13px] text-ink-muted">We apologize for the delay. Thank you for your patience.</p>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

export function OrderFood({
  dayName,
  fullDate,
  isToday,
  weekday,
  isStaff,
  date,
  place,
  cateringOff,
  offNote,
  balance,
  slots,
  existing,
}: {
  dayName: string;
  fullDate: string;
  isToday: boolean;
  weekday: number;
  isStaff: boolean;
  date: string;
  place: string;
  cateringOff: boolean;
  offNote: string | null;
  balance: number;
  slots: FoodSlot[];
  existing: ExistingOrder[];
}) {
  const { act, pending } = useAct();
  // One cart for the whole checkout: dishes from lunch AND dinner in a single order (spec §14.1).
  const [cart, setCart] = useState<Record<string, number>>({});
  const allItems = useMemo(() => slots.flatMap((s) => s.items), [slots]);
  const lines = allItems.filter((i) => (cart[i.id] ?? 0) > 0).map((i) => ({ item: i, qty: cart[i.id], subtotal: i.price * cart[i.id] }));
  const total = lines.reduce((s, l) => s + l.subtotal, 0);
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const after = balance - total;

  const setQty = (id: string, qty: number) =>
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(20, qty);
      return next;
    });

  // Lunch and dinner selections become separate orders (one per slot).
  const orderCount = slots.filter((s) => s.items.some((i) => (cart[i.id] ?? 0) > 0)).length;
  const placeOrder = () =>
    act(() => placeOrderAction({ items: lines.map((l) => ({ optionId: l.item.id, quantity: l.qty })), date }), {
      success: orderCount > 1 ? `${orderCount} orders placed — ${taka(total)}` : `Order placed — ${taka(total)}`,
      onOk: () => setCart({}),
    });

  if (!slots.length) return <EmptyMenu />;

  return (
    <div className={cateringOff ? "pb-24 lg:pb-0" : "pb-24 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-8 lg:pb-0"}>
      <div>
        <div className="px-0.5">
          <h1 className="text-[26px] font-extrabold tracking-tight">{isToday ? "Today's Meal" : `${dayName}'s Meal`}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-[15px] text-ink-muted">
            <CalendarDays size={16} className="text-[#5B4CF5]" />
            {dayName} • {fullDate}
          </p>
        </div>

        {cateringOff ? (
          <ServiceOff note={offNote} />
        ) : (
          <div className="mt-5 space-y-5">
            {slots.map((s) => (
              <SlotBox key={s.slot} s={s} weekday={weekday} isStaff={isStaff} cart={cart} setQty={setQty} />
            ))}
          </div>
        )}

        {/* Mobile: under the menu. Desktop: right column (below), except on
            catering-off days when there is no right column. */}
        <ExistingOrders
          existing={existing}
          heading={isToday ? "Today's Orders" : `${dayName}'s Orders`}
          pending={pending}
          onCancel={(id) => act(() => cancelOrderAction(id), { success: "Order cancelled" })}
          className={cateringOff ? "mt-8" : "mt-8 lg:hidden"}
        />
      </div>

      {cateringOff ? null : (
      <div className="hidden lg:sticky lg:top-8 lg:block lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:pb-2">
      <aside className="rounded-[1.6rem] border border-line bg-rice p-5 shadow-[var(--hfc-card-shadow)]">
        <h2 className="text-lg font-semibold">Your order</h2>
        {lines.length ? (
          <ul className="mt-4 space-y-3">
            {lines.map(({ item, qty, subtotal }) => (
              <li key={item.id} className="flex items-center gap-3">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#E7E7E4] dark:bg-[#14141C]">
                  <DishPhoto src={item.imageUrl} alt="" compact />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{item.title}</p>
                  <p className="text-sm text-ink-muted">×{qty}</p>
                </div>
                <p className="tnum font-semibold">{taka(subtotal)}</p>
                <button type="button" aria-label={`Remove ${item.title}`} className="text-ink-muted hover:text-ink" onClick={() => setQty(item.id, 0)}>
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-muted">Use the + buttons to build your order — lunch and dinner are placed as separate orders.</p>
        )}
        {place ? (
          <p className="mt-4 flex items-start gap-2 rounded-2xl bg-[#F4F1FF] px-3 py-2 text-sm dark:bg-[#1c1a2e]">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#5B4CF5]" />
            <span>{place}</span>
          </p>
        ) : null}
        <div className="mt-4 space-y-1 text-sm">
          <div className="flex justify-between text-base font-semibold">
            <span>Grand total</span>
            <span className="tnum">{taka(total)}</span>
          </div>
          {lines.length ? (
            <div className="flex justify-between text-[#E03131]">
              <span>Balance after delivery</span>
              <span className="tnum">{signedTaka(after)}</span>
            </div>
          ) : null}
        </div>
        <button className="btn cta mt-4 h-12 w-full" disabled={pending || !lines.length} onClick={placeOrder}>
          Place order{lines.length ? ` · ${taka(total)}` : ""}
        </button>
      </aside>
      <ExistingOrders
        existing={existing}
        heading={isToday ? "Today's Orders" : `${dayName}'s Orders`}
        pending={pending}
        onCancel={(id) => act(() => cancelOrderAction(id), { success: "Order cancelled" })}
        className="mt-6"
      />
      </div>
      )}

      {lines.length ? (
        <div
          className="fixed inset-x-0 z-30 mx-auto flex w-[min(100%-1rem,520px)] items-center gap-2.5 rounded-[2rem] bg-[#0B0B0F] px-3 py-3 text-white shadow-xl lg:hidden"
          style={{ bottom: "calc(max(0.75rem, env(safe-area-inset-bottom)) + 5rem)" }}
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#3DDC97] text-xl font-extrabold text-[#0B0B0F]">{totalQty}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px] font-bold leading-tight">
              {lines.length} item{lines.length > 1 ? "s" : ""} · <span className="tnum">{taka(total)}</span>
            </span>
            <span className="mt-0.5 block whitespace-nowrap text-[12.5px] leading-tight">
              <span className="text-white/55">After delivery: </span>
              <span className={cn("tnum font-bold", after < 0 ? "text-[#FF8A8A]" : "text-[#3DDC97]")}>{signedTaka(after)}</span>
            </span>
          </span>
          <button
            className="h-12 shrink-0 rounded-full bg-[#D4FF3A] px-5 text-base font-extrabold text-[#0B0B0F] transition hover:bg-[#c6f020] disabled:opacity-50"
            disabled={pending}
            onClick={placeOrder}
          >
            Place order
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Cloche with a prohibition badge — the "service off" illustration from the reference design. */
function ClocheOffArt() {
  return (
    <svg viewBox="0 0 220 150" className="mx-auto w-52 max-w-full" role="img" aria-label="Catering service off">
      <g stroke="#9AA0AE" strokeWidth="7" strokeLinecap="round">
        <line x1="16" y1="62" x2="42" y2="52" />
        <line x1="12" y1="88" x2="40" y2="88" />
        <line x1="178" y1="52" x2="204" y2="62" />
        <line x1="180" y1="88" x2="208" y2="88" />
      </g>
      <rect x="103" y="38" width="14" height="10" rx="4" className="fill-[#B9BEC9] dark:fill-[#8B919D]" />
      <circle cx="110" cy="34" r="8" className="fill-[#C7CBD4] dark:fill-[#9BA1AD]" />
      <path d="M55 108 A55 52 0 0 1 165 108 Z" className="fill-[#C7CBD4] dark:fill-[#9BA1AD]" />
      <path d="M78 74 A38 38 0 0 1 104 60" fill="none" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="7" strokeLinecap="round" />
      <rect x="44" y="112" width="132" height="8" rx="4" className="fill-[#AEB3BE] dark:fill-[#787E8A]" />
      <g fill="none" stroke="#E03131" strokeWidth="10">
        <circle cx="160" cy="112" r="23" />
        <line x1="143" y1="95" x2="177" y2="129" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Day-off state for the member home: amber Service Notice banner with the admin's note, then the off illustration. */
function ServiceOff({ note }: { note: string | null }) {
  return (
    <div className="mt-5">
      <div className="flex items-stretch gap-4 rounded-[1.6rem] border border-[#F0B429]/70 bg-gradient-to-br from-[#FFF6D8] to-[#FFEFC0] p-4 dark:border-[#8A6D1A] dark:from-[#3A2C07] dark:to-[#241B04] sm:p-5">
        <div className="flex items-center border-r border-[#F0B429]/50 pr-4 dark:border-[#8A6D1A]/70">
          <TriangleAlert className="h-10 w-10 shrink-0 fill-[#FFC727] text-[#3D2E06]" strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold tracking-tight text-[#B97E0C] dark:text-[#FFC727]">Service Notice</h2>
            <span className="shrink-0 rounded-full bg-[#FFC727] px-3 py-1 text-xs font-bold text-[#3D2E06]">Catering Off</span>
          </div>
          {note ? <p className="mt-1.5 text-[15px] leading-relaxed text-[#6B5410] dark:text-[#F0D48A]">{note}</p> : null}
        </div>
      </div>
      <div className="px-4 py-12 text-center">
        <ClocheOffArt />
        <h2 className="mt-7 text-[26px] font-extrabold leading-tight tracking-tight">Catering Service is Currently Off</h2>
        <p className="mx-auto mt-3 max-w-sm text-[15px] leading-relaxed text-ink-muted">
          We apologize for the inconvenience.
          <br />
          Please check again tomorrow.
        </p>
      </div>
    </div>
  );
}

function EmptyMenu() {
  return (
    <div className="px-4 py-16 text-center">
      <div className="mx-auto mb-3 h-12 w-16 rounded-b-full border-2 border-ink/70 border-t-0" aria-hidden />
      <p className="text-lg font-semibold">No dishes yet</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-ink-muted">Today’s menu will appear here when it’s published. Pull to refresh.</p>
    </div>
  );
}
