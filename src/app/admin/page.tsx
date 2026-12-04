import { DashboardHome } from "@/components/admin/dashboard-home";
import { floorLabel } from "@/lib/floors";
import { prisma } from "@/lib/prisma";
import { officeScope, requireStaff } from "@/lib/session";
import { fmtMonth, fmtShort, isDateStr, todayStr, weekdayOf } from "@/lib/time";
import { memberFloors } from "@/server/members";
import { listOffices } from "@/server/offices";
import { dashboardStats, dayOffBanner } from "@/server/stats";

export const metadata = { title: "Dashboard" };

type DashParams = { office?: string; floor?: string; period?: string; month?: string; from?: string; to?: string };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<DashParams> }) {
  const viewer = await requireStaff();
  const sp = await searchParams;
  const scope = officeScope(viewer);
  const offices = await listOffices({ scope });
  const office = sp.office && offices.some((o) => o.id === sp.office) ? sp.office : "all";
  const floors = await memberFloors(scope, office);
  const floor = sp.floor && floors.includes(sp.floor) ? sp.floor : "all";
  const date = todayStr();

  // History filter (owner, 2026-12-04): Today is the default; Monthly, All
  // Time and Custom ranges re-aim the overview tiles. The pack list and the
  // day-off banner always stay on today.
  const period = sp.period === "monthly" || sp.period === "all" || sp.period === "custom" ? sp.period : "today";
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : date.slice(0, 7);
  let from: string | null = date;
  let to: string | null = date;
  let periodLabel = "Today";
  if (period === "monthly") {
    const [y, m] = month.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    from = `${month}-01`;
    to = `${month}-${String(lastDay).padStart(2, "0")}`;
    periodLabel = fmtMonth(month);
  } else if (period === "all") {
    from = null;
    to = null;
    periodLabel = "All time";
  } else if (period === "custom") {
    from = isDateStr(sp.from) ? sp.from : date;
    to = isDateStr(sp.to) ? sp.to : date;
    if (from > to) [from, to] = [to, from];
    periodLabel = from === to ? fmtShort(from) : `${fmtShort(from)} – ${fmtShort(to)}`;
  }

  const stats = await dashboardStats(scope, { officeId: office, floor, date, from, to });
  const targets = office === "all" ? offices.filter((o) => o.active) : offices.filter((o) => o.id === office);
  const targetIds = targets.map((o) => o.id);
  const dayOff = await dayOffBanner(targetIds, date);
  const publishedToday = await prisma.menuOption.count({
    where: { officeId: { in: targetIds }, active: true, OR: [{ date }, { date: null, weekday: weekdayOf(date) }] },
  });

  const lunches = targets.map((o) => o.lunchCutoff).sort();
  const dinners = targets.map((o) => o.dinnerCutoff).sort();

  return (
    <DashboardHome
      date={date}
      office={office}
      floor={floor}
      offices={offices.map((o) => ({ value: o.id, label: o.name }))}
      floors={floors.map((f) => ({ value: f, label: floorLabel(f) }))}
      lunchCutoff={lunches[0] ?? "—"}
      dinnerCutoff={dinners[0] ?? "—"}
      published={publishedToday > 0}
      closed={dayOff.closed}
      partial={dayOff.partial}
      offToday={dayOff.offToday}
      officeCount={dayOff.total}
      note={dayOff.note}
      offFrom={dayOff.from}
      offTo={dayOff.to}
      period={period}
      periodLabel={periodLabel}
      month={month}
      rangeFrom={from ?? ""}
      rangeTo={to ?? ""}
      stats={stats}
    />
  );
}
