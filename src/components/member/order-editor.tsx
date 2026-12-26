"use client";

import { useState } from "react";
import { Minus, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { editOwnOrderAction, orderEditorAction } from "@/actions/member";
import { Modal } from "@/components/ui/modal";
import { useAct } from "@/components/ui/use-act";
import { cn } from "@/lib/cn";
import { orderNumberLabel } from "@/lib/labels";
import { taka } from "@/lib/money";
import { fmtDayFull } from "@/lib/time";
import type { OrderEditorData } from "@/server/orders";

/**
 * Edit a pending order from My Orders (before cutoff): change quantities or
 * add dishes from the same slot's menu, keeping the same order ID.
 */
export function EditOrderButton({ orderId, variant = "pill" }: { orderId: string; variant?: "pill" | "block" }) {
  const { act, pending } = useAct();
  const [data, setData] = useState<OrderEditorData | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);

  async function open() {
    setLoading(true);
    const res = await orderEditorAction(orderId);
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setData(res.data);
    setQty(Object.fromEntries(res.data.dishes.map((d) => [d.optionId, d.qty])));
  }

  const total = data ? data.dishes.reduce((s, d) => s + d.price * (qty[d.optionId] ?? 0), 0) : 0;
  const totalQty = data ? data.dishes.reduce((s, d) => s + (qty[d.optionId] ?? 0), 0) : 0;

  function save() {
    if (!data) return;
    const items = data.dishes
      .map((d) => ({ optionId: d.optionId, quantity: qty[d.optionId] ?? 0 }))
      .filter((i) => i.quantity > 0);
    act(() => editOwnOrderAction(data.orderId, { items }), {
      success: "Order updated",
      onOk: () => setData(null),
    });
  }

  return (
    <>
      {variant === "block" ? (
        <button
          type="button"
          disabled={loading}
          onClick={open}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E9E5FF] py-3.5 text-[16px] font-bold text-[#5B4CF5] transition hover:bg-[#DDD5FF] disabled:opacity-50 dark:bg-[#5B4CF5]/20 dark:text-[#C8C2FF]"
        >
          <Pencil className="h-4.5 w-4.5" />
          {loading ? "Opening…" : "Edit Order"}
        </button>
      ) : (
        <button
          type="button"
          disabled={loading}
          onClick={open}
          className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#5B4CF5]/10 px-3.5 py-1.5 text-xs font-bold text-[#5B4CF5] transition hover:bg-[#5B4CF5]/20 disabled:opacity-50"
        >
          <Pencil className="h-3.5 w-3.5" />
          {loading ? "Opening…" : "Edit order"}
        </button>
      )}
      <Modal
        open={data !== null}
        onClose={() => setData(null)}
        title={data ? `Edit order ${orderNumberLabel(data.number)}` : "Edit order"}
        subtitle={data ? `${data.slot === "LUNCH" ? "Lunch" : "Dinner"} · ${fmtDayFull(data.mealDate)} · change quantities or add meals before cutoff` : undefined}
      >
        {data ? (
          <div>
            <ul className="divide-y divide-line">
              {data.dishes.map((d) => {
                const q = qty[d.optionId] ?? 0;
                // Stocked out after ordering: may keep/reduce own qty, not increase.
                const cap = d.stockedOut ? d.qty : d.maxQty === null ? 20 : Math.min(20, d.maxQty);
                const left = d.maxQty === null ? null : d.maxQty - q;
                return (
                  <li key={d.optionId} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-bold leading-snug">{d.title}</p>
                      {d.description ? <p className="truncate text-xs text-ink-muted">{d.description}</p> : null}
                      <p className="mt-0.5 flex items-center gap-2">
                        <span className="tnum text-sm font-extrabold text-[#5B4CF5]">{taka(d.price)}</span>
                        {d.stockedOut || left === 0 ? (
                          <span className="rounded-full bg-[#FDECEC] px-2 py-0.5 text-[11px] font-bold text-[#D92B2B] dark:bg-[#2A1414] dark:text-[#FF8787]">Sold Out</span>
                        ) : left !== null && left < 10 ? (
                          <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#B45309] dark:bg-[#2A2008] dark:text-[#FBBF24]">Only {left} left</span>
                        ) : left !== null ? (
                          <span className="rounded-full bg-[#E7F7EE] px-2 py-0.5 text-[11px] font-bold text-[#1E9E5A] dark:bg-[#0F2A1D] dark:text-[#4ADE80]">Available: {left}</span>
                        ) : null}
                      </p>
                    </div>
                    <div className={cn("inline-flex shrink-0 items-center gap-3 rounded-full border border-line px-1.5 py-1", q === 0 && "opacity-70")}>
                      <button
                        type="button"
                        aria-label={`Decrease ${d.title}`}
                        disabled={q <= 0}
                        onClick={() => setQty((s) => ({ ...s, [d.optionId]: q - 1 }))}
                        className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="tnum w-5 text-center text-[15px] font-bold">{q}</span>
                      <button
                        type="button"
                        aria-label={`Increase ${d.title}`}
                        disabled={q >= cap}
                        onClick={() => setQty((s) => ({ ...s, [d.optionId]: q + 1 }))}
                        className="grid h-7 w-7 place-items-center rounded-full bg-[#5B4CF5] text-white disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
              <p className="text-sm font-semibold text-ink-muted">
                Total · {totalQty} item{totalQty === 1 ? "" : "s"}
              </p>
              <p className="tnum text-xl font-extrabold">{taka(total)}</p>
            </div>
            {totalQty === 0 ? <p className="mt-2 text-xs text-[#D92B2B]">Keep at least one meal in the order.</p> : null}
            <button type="button" className="btn btn-spice mt-4 w-full py-3" disabled={pending || totalQty === 0} onClick={save}>
              {pending ? "Saving…" : "Save changes"}
            </button>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
