"use client";
import Link from "next/link";
import { usePageTitle } from "@/lib/use-page-title";
import { fmtCount, fmtLength } from "@/lib/format";
import { isProposedKind } from "@/lib/utility";
import { useEffect, useMemo, useState } from "react";
import AppHeader from "@/components/AppHeader";
import { EmptyState, ErrorState, ListSkeleton, SlowNote, TopProgress } from "@/components/ui";
import { cachedList, fetchList } from "@/lib/cables-client";
import { fromLatLon } from "@/lib/geo";
import { groupLayouts } from "@/lib/cable-types";
import { useResource } from "@/lib/use-resource";
import { useSession } from "@/components/SessionProvider";


// Start screen: pick a layout (one drawing with all its lines). Search, or sort by the nearest to where you stand.
// The list shows instantly from the copy saved on this device and refreshes quietly in the background.
export default function Home() {
  usePageTitle("Layouts");
  const res = useResource(fetchList, cachedList);
  const { user } = useSession();
  const [query, setQuery] = useState("");
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [denied, setDenied] = useState(false);
  // Sent here by middleware when an engineer opens an admin page: say so instead
  // of silently landing home, then clean the address bar.
  useEffect(() => {
    if (new URLSearchParams(location.search).get("denied") === "admin") {
      setDenied(true);
      history.replaceState(null, "", location.pathname);
    }
  }, []);

  const nearest = () => {
    setLocating(true); setGpsError("");
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lon: p.coords.longitude }); setLocating(false); },
      () => { setGpsError("Could not get your location. Allow location access for this site."); setLocating(false); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  // Distance from you to the layout's bounding box: quick, and good enough to sort the list.
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = groupLayouts(res.data?.cables ?? []).filter((l) => !q || l.search.includes(q)).map((l) => {
      if (!me) return { l, away: null as number | null };
      const p = fromLatLon(l.zone, me.lat, me.lon);
      return { l, away: Math.hypot(Math.max(l.minE - p.e, 0, p.e - l.maxE), Math.max(l.minN - p.n, 0, p.n - l.maxN)) };
    });
    return me ? list.sort((a, b) => a.away! - b.away!) : list;
  }, [res.data, query, me]);

  const all = groupLayouts(res.data?.cables ?? []);
  const q = query.trim().toLowerCase();
  const demoShown = !!res.data && (!q || "demo layout practise practice".includes(q));
  const totalLines = all.reduce((n, l) => n + l.lines, 0);
  const totalLength = all.reduce((n, l) => n + l.lengthM, 0);

  return (
    <>
      <TopProgress active={res.refreshing && !!res.data} />
      <AppHeader title="Cable Locator" />
      <main>
        <div className="pagehead">
          <span className="eyebrow">SACL · Sami Cable Locator</span>
          <h1 className="pagetitle">Layouts</h1>
          <p className="pagesub">Pick a layout to start locating its utilities on site. Search by layout or line name, or sort by the nearest to where you stand.</p>
        </div>
        {denied && <p role="alert" className="alert">Admin access required. That page is for administrators — you can open any layout below. <button type="button" className="btn sm" onClick={() => setDenied(false)}>Dismiss</button></p>}
        {res.data && all.length > 0 && (
          <section className="stats" aria-label="Summary">
            <div className="stat accent"><b>{fmtCount(all.length)}</b><span>{all.length === 1 ? "Layout" : "Layouts"}</span></div>
            <div className="stat"><b>{fmtCount(totalLines)}</b><span>{totalLines === 1 ? "Line" : "Lines"}</span></div>
            <div className="stat"><b>{fmtLength(totalLength)}</b><span>Total length</span></div>
          </section>
        )}
        <section className="toolbar">
          <input type="search" placeholder="Search layouts or lines" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search layouts or lines" />
          <button className={`btn${locating ? " busy" : ""}`} onClick={nearest} disabled={locating}>{me ? "Sorted by nearest. Refresh" : "Nearest to me"}</button>
          {gpsError && <p role="alert" className="alert">{gpsError} <button type="button" className="btn sm" onClick={() => setGpsError("")}>Dismiss</button></p>}
          {res.data?.offline && <p className="banner warn">No connection. Showing the layouts saved on this device.</p>}
        </section>
        {res.data && all.length > 0 && (
          <div className="sectionhead">
            <h2 className="h2">{query.trim() ? "Search results" : me ? "Nearest first" : "All layouts"}</h2>
            <span className="count">{fmtCount(rows.length + (demoShown ? 1 : 0))} of {fmtCount(all.length + 1)} incl. Demo</span>
          </div>
        )}
        <section className="list cards">
          {!res.data && !res.error && <><ListSkeleton /><SlowNote show={res.slow} /></>}
          {!res.data && res.error && <ErrorState message={res.error} onRetry={res.reload} />}
          {res.data && res.data.cables.length === 0 && (
            <EmptyState title="No layouts yet" text={user?.role === "admin" ? "Add your first layout from a DXF drawing." : "An administrator needs to add a layout first."}
              action={user?.role === "admin" ? <Link className="btn primary" href="/admin">Add a layout</Link> : undefined} />
          )}
          {res.data && res.data.cables.length > 0 && rows.length === 0 && !demoShown && <p className="note">Nothing matches "{query}".</p>}
          {rows.map(({ l, away }) => (
            <Link key={l.key} href={`/locate/${encodeURIComponent(l.key)}`} className="item fade">
              <span className="rowhead"><b>{l.name}</b><span className="chev" aria-hidden="true">›</span></span>
              <span className="meta">{fmtCount(l.lines)} {l.lines === 1 ? "line" : "lines"} · {fmtLength(l.lengthM)} · {fmtCount(l.layers.length)} {l.layers.length === 1 ? "kind" : "kinds"}</span>
              {away !== null && <span className="badge neutral">About {fmtLength(away)} from you</span>}
              <span className="chips static">
                {l.layers.map((x) => <span key={x.layer} className="chip"><span className={`swatch${isProposedKind(x.layer) ? " proposed" : ""}`} style={{ background: x.color }} />{x.layer || "Other"} <span className="meta">{fmtCount(x.count)}</span></span>)}
              </span>
              {res.data?.offline && <span className="badge">Offline copy</span>}
            </Link>
          ))}
          {demoShown && (
            <Link href="/locate/demo" className="item muted">
              <span className="rowhead"><b>Demo layout</b><span className="badge neutral">Practice</span><span className="chev" aria-hidden="true">›</span></span>
              <span className="meta">Three separate lines to practise with, no site visit needed</span>
            </Link>
          )}
        </section>
      </main>
    </>
  );
}
