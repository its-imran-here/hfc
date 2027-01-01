import { redirect } from "next/navigation";
import { OrderFood, type FoodSlot } from "@/components/member/slot-menu";
import { config } from "@/lib/config";
import { prisma } from "@/lib/prisma";
import { profileComplete, requireViewer } from "@/lib/session";
import { WEEKDAYS_LONG, addDays, fmtFullDate, fmtHHmm12, hhmmToMinutes, isDateStr, minutesNow, todayStr, weekdayOf } from "@/lib/time";
import { optionsForDate } from "@/server/menu";
import { slotState } from "@/server/orders";

export const metadata = { title: "Order food" };

function closesLabel(date: string, cutoff: string, open: boolean) {
  if (!open) return null;
  if (date !== todayStr()) return `Closes ${cutoff}`;
  const mins = hhmmToMinutes(cutoff) - minutesNow();
  if (mins <= 0) return `Closes ${cutoff}`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `Closes in ${h}h ${m}m` : `Closes in ${m}m`;
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const viewer = await requireViewer();
  // Page-level twin of the layout gate: layouts don't re-run on soft
  // navigation, so a first-time member tapping Home must bounce here too.
  if (!viewer.isStaff && !profileComplete(viewer)) redirect("/app/profile");
  const { date: dateParam } = await searchParams;
  const today = todayStr();
  const max = addDays(today, config.maxAdvanceDays);
  const date = isDateStr(dateParam) && dateParam >= today && dateParam <= max ? dateParam : today;
  const zone = viewer.zone;
  const place = [zone?.name, viewer.floor ? `F${viewer.floor}` : null, viewer.company ?? null].filter(Boolean).join(" · ");
  // Day-off row carries the admin's notice note — members must SEE it on the
  // home page (Service Notice banner), not just find the slots closed.
  const offRow = zone ? await prisma.dayOff.findUnique({ where: { officeId_date: { officeId: zone.id, date } } }) : null;
  const dayOff = !!offRow;
  // Members see stocked-out dishes too, and since 2026-12-04 they also see the
  // available count per dish (owner reversed the old no-numbers rule).
  const options = zone && !dayOff ? await optionsForDate(zone.id, date, { includeStockedOut: true }) : [];
  const mine = await prisma.order.findMany({
    where: { userId: viewer.id, mealDate: date, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "desc" },
    include: {
      items: { include: { option: { select: { imageUrl: true } } } },
      office: { select: { id: true, lunchCutoff: true, dinnerCutoff: true, offerDinner: true, active: true, lunchDelivery: true, dinnerDelivery: true } },
    },
  });
  const mineDayOffs = mine.length
    ? await prisma.dayOff.findMany({ where: { date, officeId: { in: [...new Set(mine.map((o) => o.officeId))] } }, select: { officeId: true } })
    : [];
  const mineDayOffIds = new Set(mineDayOffs.map((d) => d.officeId));
  // Today's delivery delays for the offices these orders belong to, so the
  // Estimated Delivery banner can turn orange when delivery runs late.
  const mineDelays = mine.length
    ? await prisma.deliveryDelay.findMany({ where: { date, officeId: { in: [...new Set(mine.map((o) => o.officeId))] } } })
    : [];
  const delayOf = (officeId: string, slot: string) =>
    mineDelays.find((d) => d.officeId === officeId && d.slot === slot)?.delayMinutes ?? 0;

  const slots: FoodSlot[] = (["LUNCH", "DINNER"] as const)
    .filter((s) => s === "LUNCH" || zone?.offerDinner)
    .map((slot) => {
      const state = zone ? slotState(zone, date, slot, dayOff) : { open: false, reason: "Choose your office in Profile" };
      const cutoff = slot === "LUNCH" ? (zone?.lunchCutoff ?? "13:00") : (zone?.dinnerCutoff ?? "20:00");
      return {
        slot,
        cutoff,
        open: state.open,
        reason: "reason" in state ? state.reason : dayOff ? "Catering is off" : undefined,
        closesLabel: closesLabel(date, cutoff, state.open),
        items: options
          .filter((o) => o.slot === slot)
          .map((o) => ({ id: o.id, title: o.title, description: o.description, price: o.price, imageUrl: o.imageUrl, available: o.available, stockLeft: o.remaining })),
      };
    });

  const existing = mine.map((o) => ({
    id: o.id,
    number: o.number,
    // One order holds one slot only (orders are placed per slot), so the
    // first item's slot is the order's slot.
    slot: o.items[0]?.slot ?? ("LUNCH" as const),
    placedAt: o.createdAt.toISOString(),
    itemsText: o.items.map((i) => `${i.title} × ${i.quantity}`).join(", ") || "Order",
    amount: o.amount,
    status: o.status,
    paymentStatus: o.paymentStatus,
    editable:
      o.status === "PENDING" &&
      slotState(o.office, date, o.items[0]?.slot ?? "LUNCH", mineDayOffIds.has(o.officeId)).open,
    // Estimated Delivery banner (pending orders): regular location time,
    // pushed later + orange when admin marked today's delivery late.
    estimatedDelivery:
      o.status === "PENDING"
        ? (() => {
            const slot = o.items[0]?.slot ?? "LUNCH";
            const delay = delayOf(o.officeId, slot);
            const base = slot === "LUNCH" ? o.office.lunchDelivery : o.office.dinnerDelivery;
            return { label: fmtHHmm12(base, delay), delayed: delay > 0 };
          })()
        : null,
  }));

  return (
    <OrderFood
      dayName={WEEKDAYS_LONG[weekdayOf(date)]}
      fullDate={fmtFullDate(date)}
      isToday={date === today}
      weekday={weekdayOf(date)}
      isStaff={viewer.isStaff}
      date={date}
      place={place}
      cateringOff={dayOff}
      offNote={offRow?.note ?? null}
      balance={viewer.balance}
      slots={slots}
      existing={existing}
    />
  );
}
