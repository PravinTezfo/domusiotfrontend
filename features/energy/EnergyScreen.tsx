import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useHome } from "../../context/HomeContext";
import { Header } from "../../components/Layout";
import {
  EnergyData, PERIOD_KEYS, PeriodKey, PortRow, TYPE_ICON,
  controllerIds, fetchEnergy, fmtKwh, joinPorts,
} from "./energyData";

const TARIFF = 7.5; // ₹ per unit, for the rough cost hint only
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TITLE: Record<PeriodKey, string> = { day: "24 hours", week: "This week", month: "This month", prev: "Last month" };

// Periods are cut in IST by the server, so labels are read in IST too, whatever the phone's timezone.
// d() returns a Date whose UTC fields are the IST wall clock.
const IST = 330 * 60 * 1000;
const d = (ms: number) => {
  const t = new Date(ms + IST);
  return { getDate: () => t.getUTCDate(), getMonth: () => t.getUTCMonth(), getDay: () => t.getUTCDay(), getHours: () => t.getUTCHours(), getMinutes: () => t.getUTCMinutes() };
};
const monthName = (ms: number) => MONTHS[d(ms).getMonth()];
const hourText = (ms: number) => { const h = d(ms).getHours(); return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };

function compareText(k: PeriodKey, data: EnergyData): string {
  const p = data.periods[k];
  if (k === "day") return "vs previous 24 h";
  if (k === "week") return "vs last week so far";
  if (k === "month") return `vs ${monthName(p.cmpStart)} 1–${d(p.end).getDate()}`;
  return `vs ${monthName(p.cmpStart)}`;
}

function rangeText(k: PeriodKey, data: EnergyData): string {
  const p = data.periods[k];
  const s = d(p.start);
  const e = d(p.end);
  if (k === "day") return `Since ${s.getDate()} ${monthName(p.start)}, ${hourText(p.start)}`;
  if (k === "week") return `${DAYS[(s.getDay() + 6) % 7]} ${s.getDate()} ${monthName(p.start)} – today`;
  if (k === "month") return `1 – ${e.getDate()} ${monthName(p.end)}`;
  const last = d(p.end - 1);
  return `1 – ${last.getDate()} ${monthName(p.start)}`;
}

const sum = (rows: PortRow[], k: PeriodKey) => rows.reduce((s, r) => s + r.kwh[k], 0);

const Chevron: React.FC<{ open?: boolean }> = ({ open }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    className={`text-slate-500 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}><path d="m9 18 6-6-6-6" /></svg>
);

const ZeroTag = () => (
  <span className="ml-1.5 align-[1px] text-[10px] font-bold text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded-md">0 W</span>
);

const PortLine: React.FC<{ p: PortRow; k: PeriodKey }> = ({ p, k }) => (
  <div className="flex items-center gap-2.5 py-2">
    <div className="w-7 text-center text-lg">{TYPE_ICON[p.type] || "⚙️"}</div>
    <div className="flex-1 min-w-0">
      <div className="text-sm font-medium truncate">{p.name}{p.watts === 0 && <ZeroTag />}</div>
      <div className="text-xs text-slate-400 truncate">Port {p.port + 1} · {p.hours[k].toFixed(1)} h on × {p.watts} W</div>
    </div>
    <div className={`text-sm font-bold shrink-0 ${p.watts === 0 ? "text-slate-500" : ""}`}>
      {fmtKwh(p.kwh[k])}<span className="text-[11px] text-slate-400 font-semibold ml-0.5">units</span>
    </div>
  </div>
);

interface RowProps {
  icon: React.ReactNode; name: React.ReactNode; meta: React.ReactNode; kwh: number; share: number;
  dim?: boolean; open?: boolean; onClick?: () => void; children?: React.ReactNode;
}
const Row: React.FC<RowProps> = ({ icon, name, meta, kwh, share, dim, open, onClick, children }) => (
  <div className={`rounded-[20px] border overflow-hidden ${open ? "border-indigo-400/40" : "border-slate-700/60"} bg-slate-800/55`}>
    <button type="button" onClick={onClick} disabled={!onClick}
      className="w-full flex items-center gap-3 p-3.5 text-left disabled:cursor-default">
      <div className="w-[42px] h-[42px] rounded-[14px] bg-white/5 grid place-items-center text-xl shrink-0">{icon}</div>
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-[15px] truncate">{name}</div>
        <div className="text-xs text-slate-400 mt-0.5 leading-snug">{meta}</div>
        <div className="h-[5px] bg-white/5 rounded-full mt-2 overflow-hidden">
          <div className="h-full bg-indigo-400 rounded-full" style={{ width: `${Math.min(100, share)}%` }} />
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className={`font-bold text-[15px] ${dim ? "text-slate-500" : ""}`}>
          {fmtKwh(kwh)}<span className="text-[11px] text-slate-400 font-semibold ml-0.5">units</span>
        </div>
        <div className="text-[11px] text-slate-500 mt-0.5">{share.toFixed(0)}%</div>
      </div>
      {onClick && <Chevron open={open} />}
    </button>
    {open && children && <div className="border-t border-slate-700/60 px-3.5 pt-1 pb-2.5">{children}</div>}
  </div>
);

function Chart({ data, k }: { data: EnergyData; k: PeriodKey }) {
  const s = data.series[k];
  const max = Math.max(...s.kwh, 0.0001);
  const now = data.generatedAt;
  const lastIdx = s.starts.reduce((acc, st, i) => (st <= now ? i : acc), -1);
  let labels: string[];
  if (k === "day") labels = [0, 6, 12, 18, 23].map((i) => hourText(s.starts[i]));
  else if (k === "week") labels = DAYS;
  else labels = ["1", "8", "15", "22", String(s.starts.length)];
  return (
    <>
      <div className="flex items-end gap-[3px] h-[84px] mt-4" aria-hidden>
        {s.kwh.map((v, i) => {
          const future = s.starts[i] > now;
          return (
            <div key={i} title={`${fmtKwh(v)} units`}
              className={`flex-1 rounded-t ${future ? "bg-white/5" : i === lastIdx && k !== "prev" ? "bg-indigo-400" : "bg-indigo-400/35"}`}
              style={{ height: future ? 3 : `${Math.max(3, (v / max) * 100)}%` }} />
          );
        })}
      </div>
      <div className="flex justify-between text-[10px] text-slate-500 mt-1.5">{labels.map((l, i) => <span key={i}>{l}</span>)}</div>
    </>
  );
}

export const EnergyScreen: React.FC = () => {
  const { state } = useHome();
  const navigate = useNavigate();
  const ids = useMemo(() => controllerIds(state.rooms), [state.rooms]);
  const idsKey = ids.join(",");
  const [data, setData] = useState<EnergyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [tab, setTab] = useState<"room" | "device" | "port">("room");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    if (!idsKey) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchEnergy(idsKey.split(",")));
    } catch (e: any) {
      setError(e?.message || "Could not load energy data");
    } finally {
      setLoading(false);
    }
  }, [idsKey]);

  useEffect(() => { load(); }, [load]);
  // refresh when the app comes back to the foreground
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [load]);

  const rows = useMemo(() => (data ? joinPorts(state.rooms, data) : []), [data, state.rooms]);
  const zeroCount = rows.filter((r) => r.watts === 0).length;
  const total = sum(rows, period);
  const anyRecorded = rows.some((r) => PERIOD_KEYS.some((k) => r.hours[k] > 0));
  const toggle = (id: string) => setOpen((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const share = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  const byKwh = (a: PortRow, b: PortRow) => b.kwh[period] - a.kwh[period];

  const groups = useMemo(() => {
    const rooms = state.rooms
      .map((room) => ({ room, ports: rows.filter((r) => r.roomId === room.id) }))
      .filter((g) => g.ports.length > 0);
    const devices = rooms.flatMap(({ room, ports }) =>
      Array.from(new Set(ports.map((p) => p.deviceId))).map((id) => ({ id, room, ports: ports.filter((p) => p.deviceId === id) })));
    return { rooms, devices };
  }, [rows, state.rooms]);

  let list: React.ReactNode = null;
  if (tab === "room") {
    list = groups.rooms
      .map((g) => ({ ...g, k: sum(g.ports, period) }))
      .sort((a, b) => b.k - a.k)
      .map(({ room, ports, k }) => {
        const ctrls = Array.from(new Set(ports.map((p) => p.deviceId)));
        return (
          <Row key={room.id} icon={room.icon} name={room.name} kwh={k} share={share(k)}
            meta={`${ctrls.length} device${ctrls.length === 1 ? "" : "s"} · ${ports.length} ports`}
            open={open.has(room.id)} onClick={() => toggle(room.id)}>
            {ctrls.map((c) => {
              const cp = ports.filter((p) => p.deviceId === c);
              return (
                <div key={c}>
                  <div className="flex justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wide mt-3 mb-1">
                    <span>{c}</span><span className="normal-case">{fmtKwh(sum(cp, period))} units</span>
                  </div>
                  {[...cp].sort(byKwh).map((p) => <PortLine key={p.key} p={p} k={period} />)}
                </div>
              );
            })}
          </Row>
        );
      });
  } else if (tab === "device") {
    list = groups.devices
      .map((g) => ({ ...g, k: sum(g.ports, period) }))
      .sort((a, b) => b.k - a.k)
      .map(({ id, room, ports, k }) => (
        <Row key={id}
          icon={<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#a5b4fc" strokeWidth="2" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 9h6v6H9z" /></svg>}
          name={id} meta={`${room.name} · ${ports.length} ports`} kwh={k} share={share(k)}
          open={open.has(id)} onClick={() => toggle(id)}>
          {[...ports].sort(byKwh).map((p) => <PortLine key={p.key} p={p} k={period} />)}
        </Row>
      ));
  } else {
    list = [...rows].sort(byKwh).map((p) => (
      <Row key={p.key} icon={TYPE_ICON[p.type] || "⚙️"} dim={p.watts === 0}
        name={<>{p.name}{p.watts === 0 && <ZeroTag />}</>}
        meta={<>{p.roomName} · Port {p.port + 1}<br />{p.hours[period].toFixed(1)} h on × {p.watts} W</>}
        kwh={p.kwh[period]} share={share(p.kwh[period])} />
    ));
  }


  return (
    <>
      <Header title="Energy Meter" subtitle="Units used at home" userName={state.userName} onRefresh={load} />
      <main className="flex-1 overflow-y-auto px-5 pb-7 relative">
        {loading && (
          <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20 bg-indigo-500 text-white px-4 py-1 rounded-full text-xs font-bold shadow-lg">Updating...</div>
        )}

        {ids.length === 0 ? (
          <div className="text-center p-12 bg-slate-800/30 rounded-3xl border border-dashed border-slate-700 mt-4">
            <div className="text-4xl mb-4 opacity-30">⚡</div>
            <p className="text-slate-400 font-medium">No devices yet</p>
            <p className="text-xs text-slate-500 mt-2">Contact admin to link devices to your account</p>
          </div>
        ) : !data ? (
          error ? (
            <div className="text-center p-8 bg-slate-800/40 rounded-3xl border border-slate-700 mt-4">
              <p className="text-slate-300 font-medium">{error}</p>
              <button onClick={load} className="mt-4 bg-indigo-500 hover:bg-indigo-600 px-5 py-2.5 rounded-2xl font-bold text-sm">Try again</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 mt-1">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-[104px] rounded-[20px] bg-slate-800/60 animate-pulse" />)}
              <div className="col-span-2 h-48 rounded-3xl bg-slate-800/60 animate-pulse mt-1" />
            </div>
          )
        ) : (
          <>
            <div className="flex items-center gap-3 mb-3.5 px-3.5 py-2.5 rounded-[18px] bg-slate-800/60 border border-slate-700/60">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold">Port watts</div>
                <div className="text-xs text-slate-400 truncate">{rows.length - zeroCount} of {rows.length} ports set</div>
              </div>
              <button onClick={() => navigate("/energy/watts")}
                className="flex items-center gap-1.5 shrink-0 bg-indigo-500 hover:bg-indigo-600 text-white text-[13px] font-bold px-3.5 py-2.5 rounded-xl shadow-lg shadow-indigo-500/20">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" /></svg>
                {zeroCount === rows.length ? "Set up watts" : "Edit watts"}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {PERIOD_KEYS.map((k) => {
                const v = sum(rows, k);
                const c = rows.reduce((s, r) => s + r.cmpKwh[k], 0);
                const delta = c > 0 ? Math.round(((v - c) / c) * 100) : null;
                const on = k === period;
                return (
                  <button key={k} onClick={() => { setPeriod(k); }} aria-pressed={on}
                    className={`p-3.5 rounded-[20px] text-left border transition-colors ${on ? "bg-indigo-600/15 border-indigo-400/55" : "bg-slate-800/60 border-slate-700/60"}`}>
                    <div className={`text-[11px] font-bold uppercase tracking-wide ${on ? "text-indigo-300" : "text-slate-400"}`}>{TITLE[k]}</div>
                    <div className="text-2xl font-bold mt-1.5">{fmtKwh(v)}<span className="text-[13px] font-semibold text-slate-400 ml-1">units</span></div>
                    <div className="text-[11px] font-semibold mt-1 truncate">
                      {delta === null ? <span className="text-slate-500 font-medium">{compareText(k, data)}: no data</span> : (
                        <>
                          <span className={delta > 0 ? "text-red-300" : "text-green-300"}>{delta > 0 ? "▲" : "▼"} {Math.abs(delta)}%</span>
                          <span className="text-slate-500 font-medium"> {compareText(k, data)}</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="glass rounded-3xl p-[18px] pb-3.5 mt-4">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {period === "day" ? "Hourly" : "Daily"} usage · {TITLE[period]}
                  </div>
                  <div className="text-[28px] font-extrabold tracking-tight mt-1.5 leading-none">
                    {period === "day"
                      ? <>{fmtKwh(total / 24)}<span className="text-base font-semibold text-slate-400 ml-1">units / hour avg</span></>
                      : <>{fmtKwh(total / Math.max(1, (data.periods[period].end - data.periods[period].start) / 86400000))}<span className="text-base font-semibold text-slate-400 ml-1">units / day avg</span></>}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{rangeText(period, data)}</div>
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-1.5 rounded-full bg-white/5 text-slate-300 whitespace-nowrap" title={`At ₹${TARIFF} per unit`}>
                  ≈ ₹{Math.round(total * TARIFF).toLocaleString("en-IN")}
                </span>
              </div>
              <Chart data={data} k={period} />
            </div>

            {zeroCount > 0 && (
              <button onClick={() => navigate("/energy/watts")}
                className="w-full flex gap-3 items-center p-3.5 mt-3.5 rounded-[18px] bg-amber-500/10 border border-amber-500/30 text-left">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fcd34d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-amber-300">{zeroCount} port{zeroCount === 1 ? " has" : "s have"} no wattage set</div>
                  <div className="text-xs text-slate-300">Their usage counts as 0 units.</div>
                </div>
                <span className="ml-auto text-amber-300 text-xs font-bold whitespace-nowrap">Set watts ›</span>
              </button>
            )}

            {!anyRecorded && (
              <div className="mt-3.5 p-3.5 rounded-[18px] bg-indigo-500/10 border border-indigo-500/25 text-[13px] text-slate-300 leading-relaxed">
                No ON time recorded yet. The meter counts from when this update was installed, so totals fill in as ports are switched on.
              </div>
            )}

            <div className="flex bg-slate-800/80 border border-slate-700/60 p-1 rounded-2xl mt-5" role="tablist">
              {(["room", "device", "port"] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setOpen(new Set()); }}
                  className={`flex-1 py-2.5 rounded-xl text-[13px] font-semibold transition-colors ${tab === t ? "bg-indigo-500 text-white shadow-lg shadow-indigo-500/30" : "text-slate-400"}`}>
                  {t === "room" ? "Rooms" : t === "device" ? "Devices" : "Ports"}
                </button>
              ))}
            </div>
            <div className="flex justify-between items-baseline mx-1 mt-4 mb-2.5">
              <h2 className="text-[17px] font-bold">By {tab}</h2>
              <span className="text-xs text-slate-500">
                {tab === "port" ? `${rows.length} ports, highest first` : tab === "room" ? "Tap a room for details" : "Tap a device for its ports"}
              </span>
            </div>
            <div className="flex flex-col gap-2.5">{list}</div>
            <p className="text-[11px] text-slate-500 text-center mt-5 leading-relaxed">
              Units = port watts × time the port was ON. 1 unit = 1 kWh.<br />Updated every 5 minutes.
            </p>
          </>
        )}
      </main>
    </>
  );
};
