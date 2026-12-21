import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useHome } from "../../context/HomeContext";
import { Header } from "../../components/Layout";
import { TYPE_ICON, WATT_PRESETS, controllerIds, fetchPortWatts, listPorts, savePortWatts } from "./energyData";

const MAX_W = 10000;

export const PortWattageScreen: React.FC = () => {
  const { state } = useHome();
  const navigate = useNavigate();
  const ports = useMemo(() => listPorts(state.rooms), [state.rooms]);
  const ids = useMemo(() => controllerIds(state.rooms), [state.rooms]);
  const idsKey = ids.join(",");

  const [saved, setSaved] = useState<Record<string, number> | null>(null); // key -> watts on the server
  const [draft, setDraft] = useState<Record<string, string>>({}); // key -> text being edited
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [onlyZero, setOnlyZero] = useState(false);
  const [presetFor, setPresetFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!idsKey) { setSaved({}); return; }
    setError(null);
    try {
      const w = await fetchPortWatts(idsKey.split(","));
      const flat: Record<string, number> = {};
      for (const [dev, perPort] of Object.entries(w)) for (const [p, v] of Object.entries(perPort)) flat[`${dev}_${p}`] = Number(v) || 0;
      setSaved(flat);
    } catch (e: any) {
      setError(e?.message || "Could not load port wattage");
    }
  }, [idsKey]);
  useEffect(() => { load(); }, [load]);

  const valueOf = (key: string): number => {
    if (key in draft && draft[key] !== "") {
      const n = Math.round(Number(draft[key]));
      return Number.isFinite(n) ? Math.min(MAX_W, Math.max(0, n)) : 0;
    }
    return saved?.[key] ?? 0;
  };
  const isDirty = (key: string) => key in draft && valueOf(key) !== (saved?.[key] ?? 0);
  const dirtyKeys = ports.map((p) => p.key).filter(isDirty);
  const overLimit = Object.values(draft).some((t) => Number(t) > MAX_W);
  const zeroCount = ports.filter((p) => valueOf(p.key) === 0).length;

  const setW = (key: string, text: string) => setDraft((d) => ({ ...d, [key]: text.replace(/[^\d]/g, "").slice(0, 5) }));
  // Tapping a box empties it (old value stays as the grey hint), so typing always replaces the
  // number. Phones put the caret after the old value, so "75" + "100" used to become "75100".
  const startEdit = (key: string) => {
    setPresetFor(key);
    setDraft((d) => (key in d ? d : { ...d, [key]: "" }));
  };
  // Left empty: keep the old value
  const endEdit = (key: string) => setDraft((d) => {
    if (d[key] !== "") return d;
    const { [key]: _, ...rest } = d;
    return rest;
  });

  const discard = () => { setDraft({}); setPresetFor(null); };
  const save = async () => {
    if (!saved || dirtyKeys.length === 0) return;
    if (overLimit) { toast.error(`Watts can be at most ${MAX_W}`); return; }
    const changes = dirtyKeys.map((key) => {
      const p = ports.find((x) => x.key === key)!;
      return { deviceId: p.controllerId, portNumber: p.port, watts: valueOf(key) };
    });
    setSaving(true);
    try {
      await savePortWatts(changes);
      setSaved((s) => ({ ...s, ...Object.fromEntries(dirtyKeys.map((k) => [k, valueOf(k)])) }));
      setDraft({});
      setPresetFor(null);
      toast.success("Port wattage saved");
    } catch (e: any) {
      toast.error(e?.message || "Could not save port wattage");
    } finally {
      setSaving(false);
    }
  };

  const q = query.trim().toLowerCase();
  const shown = ports.filter((p) =>
    (!onlyZero || (saved?.[p.key] ?? 0) === 0) &&
    (!q || [p.name, p.room.name, p.controllerId].some((s) => s.toLowerCase().includes(q))));

  const rooms = state.rooms
    .map((room) => ({ room, ports: shown.filter((p) => p.room.id === room.id) }))
    .filter((g) => g.ports.length > 0);

  const goBack = () => {
    if (dirtyKeys.length && !window.confirm("Discard unsaved wattage changes?")) return;
    navigate("/energy");
  };

  return (
    <>
      <Header title="Port Wattage" subtitle="Power rating of what each port runs" userName={state.userName} onBack={goBack} />
      <main className="flex-1 overflow-y-auto px-5 pb-28">
        <div className="flex gap-3 p-3.5 rounded-[18px] bg-indigo-500/10 border border-indigo-500/25 text-[13px] text-slate-300 leading-relaxed">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a5b4fc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" /></svg>
          <div>Enter the watts printed on the appliance label. <b className="text-white">New ports start at 0 W</b> and are not counted in the Energy Meter until you set them.</div>
        </div>

        <label className="flex items-center gap-2.5 bg-slate-800 border border-slate-700 rounded-2xl px-3.5 mt-3.5 focus-within:ring-2 focus-within:ring-indigo-500">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-slate-500 shrink-0"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search room, device or port"
            className="flex-1 bg-transparent py-3 outline-none text-base text-white placeholder:text-slate-500" />
        </label>

        <div className="flex gap-2 mt-3 flex-wrap">
          <button onClick={() => setOnlyZero(false)}
            className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${!onlyZero ? "bg-indigo-500 border-indigo-500 text-white" : "bg-slate-800/80 border-slate-700 text-slate-300"}`}>
            All {ports.length}
          </button>
          <button onClick={() => setOnlyZero(true)}
            className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${onlyZero ? "bg-amber-500 border-amber-500 text-slate-900" : "bg-amber-500/10 border-amber-500/35 text-amber-300"}`}>
            Not set (0 W) · {zeroCount}
          </button>
        </div>

        {error ? (
          <div className="text-center p-8 bg-slate-800/40 rounded-3xl border border-slate-700 mt-5">
            <p className="text-slate-300 font-medium">{error}</p>
            <button onClick={load} className="mt-4 bg-indigo-500 hover:bg-indigo-600 px-5 py-2.5 rounded-2xl font-bold text-sm">Try again</button>
          </div>
        ) : !saved ? (
          <div className="mt-6 space-y-3">{[0, 1].map((i) => <div key={i} className="h-56 rounded-3xl bg-slate-800/60 animate-pulse" />)}</div>
        ) : ports.length === 0 ? (
          <p className="text-center text-slate-500 mt-10">No ports to set yet.</p>
        ) : rooms.length === 0 ? (
          <p className="text-center text-slate-500 mt-10">{onlyZero ? "Every port has a wattage set." : "No port matches your search."}</p>
        ) : rooms.map(({ room, ports: rp }) => {
          const ctrls = Array.from(new Set(rp.map((p) => p.controllerId)));
          return (
            <section key={room.id}>
              <div className="flex items-center gap-2.5 mt-6 mb-2.5 mx-1">
                <span className="text-[22px]">{room.icon}</span>
                <h2 className="text-[17px] font-bold truncate">{room.name}</h2>
                <span className="ml-auto text-xs text-slate-500 shrink-0">{rp.length} ports</span>
              </div>
              {ctrls.map((c) => {
                const cp = rp.filter((p) => p.controllerId === c);
                const online = String(room.devices.find((d) => d.id.startsWith(c + "_"))?.deviceStatus || "").toLowerCase() === "online";
                return (
                  <div key={c} className="glass rounded-3xl px-3.5 pt-1.5 pb-2 mb-2.5">
                    <div className="flex items-center gap-2 pt-2.5 pb-2 border-b border-slate-700/60">
                      <span className={`w-2 h-2 rounded-full ${online ? "bg-green-500" : "bg-red-500"}`} />
                      <span className="text-[13px] font-bold truncate">{c}</span>
                      <span className="ml-auto text-[11px] text-slate-500 shrink-0">{cp.length} ports</span>
                    </div>
                    {cp.map((p) => {
                      const w = valueOf(p.key);
                      const dirty = isDirty(p.key);
                      const text = p.key in draft ? draft[p.key] : String(w);
                      return (
                        <div key={p.key} className="border-b border-slate-700/35 last:border-b-0">
                          <div className="flex items-center gap-3 py-2.5">
                            <div className="w-[38px] h-[38px] rounded-xl bg-white/5 grid place-items-center text-lg shrink-0">{TYPE_ICON[p.type] || "⚙️"}</div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold truncate">{p.name}</div>
                              <div className="text-[11px] text-slate-400">
                                Port {p.port + 1}
                                {Number(draft[p.key]) > MAX_W ? <span className="text-red-300"> · max {MAX_W} W</span>
                                  : w === 0 && <span className="text-amber-300"> · not counted</span>}
                              </div>
                            </div>
                            <label className={`flex items-center w-[108px] shrink-0 bg-slate-900 border rounded-[14px] pr-3 pl-1 transition ${dirty ? "border-indigo-400 ring-[3px] ring-indigo-500/20" : w === 0 ? "border-amber-500/40" : "border-slate-700"}`}>
                              <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={`${p.name} watts`}
                                value={text}
                                placeholder={String(saved?.[p.key] ?? 0)}
                                onFocus={() => startEdit(p.key)}
                                onBlur={() => endEdit(p.key)}
                                onChange={(e) => setW(p.key, e.target.value)}
                                className={`w-full bg-transparent outline-none text-right font-bold text-base py-2.5 px-1 placeholder:text-slate-500 ${w === 0 && !dirty ? "text-amber-300" : "text-white"}`} />
                              <span className="text-slate-400 font-semibold text-sm">W</span>
                            </label>
                          </div>
                          {presetFor === p.key && (
                            <div className="flex gap-1.5 pl-[50px] pb-3 flex-wrap">
                              {(WATT_PRESETS[p.type] || WATT_PRESETS.other).map((v) => (
                                <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setW(p.key, String(v))}
                                  className="text-xs font-semibold px-2.5 py-1.5 rounded-[10px] bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                                  {v} W
                                </button>
                              ))}
                              <button type="button" onClick={() => setPresetFor(null)}
                                className="text-xs font-semibold px-2.5 py-1.5 rounded-[10px] text-slate-400 border border-slate-700">Done</button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          );
        })}
      </main>

      {dirtyKeys.length > 0 && (
        <div className="absolute left-0 right-0 bottom-0 px-5 pt-3.5 pb-4 safe-area-bottom flex gap-2.5 bg-gradient-to-t from-slate-900 via-slate-900 to-slate-900/0 z-30">
          <button onClick={discard} disabled={saving}
            className="px-5 py-3.5 rounded-[18px] bg-slate-800 border border-slate-700 text-slate-300 font-bold disabled:opacity-50">Discard</button>
          <button onClick={save} disabled={saving || overLimit}
            className="flex-1 py-3.5 rounded-[18px] bg-indigo-500 hover:bg-indigo-600 font-bold shadow-lg shadow-indigo-500/30 disabled:opacity-60">
            {saving ? "Saving..." : `Save ${dirtyKeys.length} change${dirtyKeys.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}
    </>
  );
};
