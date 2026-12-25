import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { UserError } from "@/lib/action";
import { addDays, isDateStr } from "@/lib/time";
import { listOffices, type OfficeScope } from "@/server/offices";
import { memberScopeWhere } from "@/server/members";

export type DashboardFilters = {
  officeId?: string;
  floor?: string;
  /** Today — the pack list and other day-bound parts always use this date. */
  date: string;
  /** History-filter range for the overview tiles (owner, 2026-12-04). Both null
   * = all time; when omitted entirely the range is just `date`. */
  from?: string | null;
  to?: string | null;
};

function scopedOfficeIds(scope: OfficeScope, officeId?: string): string[] | null {
  if (officeId && officeId !== "all") return scope && !scope.includes(officeId) ? [] : [officeId];
  return scope;
}

export async function dashboardStats(scope: OfficeScope, f: DashboardFilters) {
  const officeIds = scopedOfficeIds(scope, f.officeId);
  const floor = f.floor && f.floor !== "all" ? f.floor : undefined;

  // The overview tiles follow the history-filter range; the pack list below
  // always stays on today (it is the kitchen's work queue, not a report).
  const from = f.from === undefined ? f.date : f.from;
  const to = f.to === undefined ? f.date : f.to;
  const rangeWhere: Prisma.OrderWhereInput = {
    ...(from || to ? { mealDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(officeIds ? { officeId: { in: officeIds } } : {}),
    ...(floor ? { user: { floor } } : {}),
  };
  const orderInclude = {
    office: { select: { id: true, name: true } },
    items: { include: { option: { select: { imageUrl: true } } } },
    user: { select: { id: true, name: true, floor: true, company: true } },
  } satisfies Prisma.OrderInclude;
  const userWhere: Prisma.UserWhereInput = {
    banned: false,
    ...(officeIds ? { zoneId: { in: officeIds } } : memberScopeWhere(null)),
    ...(floor ? { floor } : {}),
  };

  const [orders, packOrders, users] = await Promise.all([
    prisma.order.findMany({ where: rangeWhere, include: orderInclude, orderBy: [{ createdAt: "asc" }] }),
    prisma.order.findMany({
      where: { mealDate: f.date, ...(officeIds ? { officeId: { in: officeIds } } : {}), ...(floor ? { user: { floor } } : {}) },
      include: orderInclude,
      orderBy: [{ createdAt: "asc" }],
    }),
    prisma.user.findMany({ where: userWhere, select: { id: true, balance: true } }),
  ]);

  const live = orders.filter((o) => o.status !== "CANCELLED");
  const packLive = packOrders.filter((o) => o.status !== "CANCELLED");

  let creditBalance = 0;
  let outstandingDue = 0;
  let usersWithDue = 0;
  for (const u of users) {
    if (u.balance > 0) creditBalance += u.balance;
    else if (u.balance < 0) {
      outstandingDue += -u.balance;
      usersWithDue += 1;
    }
  }

  // Pack grouped by dish (slot + title) across all offices in scope, with a
  // per-office breakdown inside each dish — offices sorted by portions, dishes
  // sorted by highest portions first.
  type PackPerson = { orderId: string; name: string; floor: string | null; company: string | null; quantity: number; status: string };
  type PackOffice = { officeName: string; orders: number; portions: number; amount: number; people: PackPerson[] };
  const pack = new Map<
    string,
    { key: string; slot: string; title: string; imageUrl: string | null; orders: number; portions: number; amount: number; offices: Map<string, PackOffice> }
  >();
  for (const o of packLive) {
    for (const item of o.items) {
      const key = `${item.slot}|${item.title}`;
      const entry = pack.get(key) ?? {
        key,
        slot: item.slot,
        title: item.title,
        imageUrl: item.option?.imageUrl ?? null,
        orders: 0,
        portions: 0,
        amount: 0,
        offices: new Map<string, PackOffice>(),
      };
      entry.orders += 1;
      entry.portions += item.quantity;
      entry.amount += item.subtotal;
      if (!entry.imageUrl && item.option?.imageUrl) entry.imageUrl = item.option.imageUrl;
      const office = entry.offices.get(o.officeId) ?? { officeName: o.office.name, orders: 0, portions: 0, amount: 0, people: [] };
      office.orders += 1;
      office.portions += item.quantity;
      office.amount += item.subtotal;
      office.people.push({
        orderId: o.id,
        name: o.user.name ?? "Member",
        floor: o.user.floor,
        company: o.user.company,
        quantity: item.quantity,
        status: o.status,
      });
      entry.offices.set(o.officeId, office);
      pack.set(key, entry);
    }
  }

  // "Total Cash Received" = cash collected inside the history-filter range
  // (by paidAt, Asia/Dhaka), across orders in scope — not merely cash-paid
  // orders for those meal dates.
  const dhakaDate = (d: Date) => new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
  const cashRows = await prisma.order.findMany({
    where: {
      paymentStatus: "CASH_PAID",
      paidAt: { not: null },
      ...(officeIds ? { officeId: { in: officeIds } } : {}),
      ...(floor ? { user: { floor } } : {}),
    },
    select: { amount: true, paidAt: true },
  });

  return {
    totalOrders: live.length,
    portions: live.reduce((s, o) => s + o.items.reduce((q, i) => q + i.quantity, 0), 0),
    delivered: live.filter((o) => o.status === "DELIVERED").length,
    pending: live.filter((o) => o.status === "PENDING").length,
    // Bill-at-delivery: a sale counts only once the order is DELIVERED.
    // Pending orders are work to do, not money earned — they must not
    // inflate Total Sale (owner's rule, 2026-11-24).
    totalSales: live.filter((o) => o.status === "DELIVERED").reduce((s, o) => s + o.amount, 0),
    cashPaid: cashRows
      .filter((o) => {
        if (!o.paidAt) return false;
        const d = dhakaDate(o.paidAt);
        return (!from || d >= from) && (!to || d <= to);
      })
      .reduce((s, o) => s + o.amount, 0),
    creditBalance,
    activeUsers: users.length,
    usersWithDue,
    outstandingDue,
    pack: [...pack.values()]
      .map((d) => ({ ...d, offices: [...d.offices.values()].sort((a, b) => b.portions - a.portions || b.orders - a.orders) }))
      .sort((a, b) => b.portions - a.portions || b.orders - a.orders),
  };
}

/** Is every office in scope on day-off for this date? */
export async function dayOffState(officeIds: string[], date: string) {
  if (!officeIds.length) return { closed: false, total: 0, off: 0 };
  const off = await prisma.dayOff.count({ where: { date, officeId: { in: officeIds } } });
  return { closed: off === officeIds.length, total: officeIds.length, off };
}

export type DayOffBanner = {
  closed: boolean;
  partial: boolean;
  offToday: number;
  total: number;
  note: string | null;
  /** Contiguous all-off range that contains today, when today is fully off. */
  from: string | null;
  to: string | null;
};

export async function dayOffBanner(officeIds: string[], today: string): Promise<DayOffBanner> {
  const empty: DayOffBanner = { closed: false, partial: false, offToday: 0, total: officeIds.length, note: null, from: null, to: null };
  if (!officeIds.length) return empty;
  const rows = await prisma.dayOff.findMany({
    where: { officeId: { in: officeIds }, date: { gte: addDays(today, -120), lte: addDays(today, 120) } },
    select: { date: true, note: true },
  });
  const byDate = new Map<string, { n: number; note: string | null }>();
  for (const row of rows) {
    const entry = byDate.get(row.date) ?? { n: 0, note: null };
    entry.n += 1;
    if (row.note) entry.note = row.note;
    byDate.set(row.date, entry);
  }
  const todayRow = byDate.get(today);
  const offToday = todayRow?.n ?? 0;
  const closed = offToday === officeIds.length;
  const full = (date: string) => (byDate.get(date)?.n ?? 0) === officeIds.length;
  let from: string | null = null;
  let to: string | null = null;
  if (closed) {
    from = today;
    to = today;
    while (full(addDays(from, -1))) from = addDays(from, -1);
    while (full(addDays(to, 1))) to = addDays(to, 1);
  }
  return {
    closed,
    partial: offToday > 0 && !closed,
    offToday,
    total: officeIds.length,
    note: todayRow?.note ?? null,
    from,
    to,
  };
}

export async function officeIdsForFilter(scope: OfficeScope, office: string) {
  if (office === "all") {
    const ids = (await listOffices({ scope, activeOnly: true })).map((o) => o.id);
    if (!ids.length) throw new UserError("No active office to update.");
    return ids;
  }
  if (scope && !scope.includes(office)) throw new UserError("You can't change that location.");
  const row = await prisma.office.findUnique({ where: { id: office }, select: { id: true } });
  if (!row) throw new UserError("Office not found.");
  return [row.id];
}

export async function setDayOff(officeIds: string[], date: string, off: boolean, note?: string | null) {
  if (off) {
    await prisma.$transaction(
      officeIds.map((officeId) =>
        prisma.dayOff.upsert({
          where: { officeId_date: { officeId, date } },
          create: { officeId, date, note: note ?? null },
          update: { note: note ?? null },
        }),
      ),
    );
  } else {
    await prisma.dayOff.deleteMany({ where: { date, officeId: { in: officeIds } } });
  }
}

/** Write one DayOff row per date per office. Existing rows in the range keep the new note. */
export async function setDayOffRange(officeIds: string[], start: string, end: string, note: string | null) {
  if (!isDateStr(start) || !isDateStr(end)) throw new UserError("Pick valid dates.");
  if (end < start) throw new UserError("End date is before the start date.");
  const dates: string[] = [];
  let cursor = start;
  for (let i = 0; i < 62 && cursor <= end; i++) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  if (dates[dates.length - 1] !== end) throw new UserError("Pick a range of 62 days or fewer.");
  const trimmed = note?.trim() || null;
  if (trimmed && trimmed.length > 500) throw new UserError("Keep the note under 500 characters.");
  await prisma.$transaction(
    dates.flatMap((date) =>
      officeIds.map((officeId) =>
        prisma.dayOff.upsert({
          where: { officeId_date: { officeId, date } },
          create: { officeId, date, note: trimmed },
          update: { note: trimmed },
        }),
      ),
    ),
  );
}

/** Lift closures from today forward for the offices in the current filter. Past dates stay as history. */
export async function resumeCatering(officeIds: string[], fromDate: string) {
  if (!officeIds.length) return;
  await prisma.dayOff.deleteMany({ where: { officeId: { in: officeIds }, date: { gte: fromDate } } });
}

export type DistributionFilters = { officeId?: string; floor?: string; date: string; q?: string };

export async function distributionOrders(scope: OfficeScope, f: DistributionFilters) {
  const officeIds = scopedOfficeIds(scope, f.officeId);
  const q = f.q?.trim();
  const rows = await prisma.order.findMany({
    where: {
      mealDate: f.date,
      ...(officeIds ? { officeId: { in: officeIds } } : {}),
      user: {
        ...(f.floor && f.floor !== "all" ? { floor: f.floor } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { employeeId: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
    },
    include: {
      office: { select: { name: true } },
      placedBy: { select: { name: true } },
      items: true,
      user: { select: { id: true, name: true, employeeId: true, floor: true, company: true, building: true } },
    },
  });
  // Delivered sorting (owner's serial rule, clarified 2026-12-02 and
  // 2026-12-14): unpaid delivered orders come first, most recently delivered
  // on top; marking an order paid (Cash Paid / Wallet Charged) sinks it below
  // every unpaid one, and the paid section is ordered by payment time — the
  // order he just settled sits at the top of the settled section, not placed
  // by its (possibly much earlier) delivery time. Pending are newest-first
  // (owner, 2026-12-25): the latest order tops the list, older ones sink.
  const pending = rows
    .filter((o) => o.status === "PENDING")
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.number - a.number);
  const delivered = rows
    .filter((o) => o.status === "DELIVERED")
    .sort((a, b) => {
      const aPaid = a.paymentStatus !== "UNPAID" ? 1 : 0;
      const bPaid = b.paymentStatus !== "UNPAID" ? 1 : 0;
      if (aPaid !== bPaid) return aPaid - bPaid;
      const aKey = (aPaid ? (a.paidAt ?? a.deliveredAt ?? a.createdAt) : (a.deliveredAt ?? a.createdAt)).getTime();
      const bKey = (bPaid ? (b.paidAt ?? b.deliveredAt ?? b.createdAt) : (b.deliveredAt ?? b.createdAt)).getTime();
      if (bKey !== aKey) return bKey - aKey;
      return b.number - a.number;
    });
  const cancelled = rows.filter((o) => o.status === "CANCELLED").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return [...pending, ...delivered, ...cancelled];
}
