import type { Guidance, Pt } from "@/lib/engine";
import { fmtDistance, fmtLength } from "@/lib/format";
import { mapsLink, toLatLon } from "@/lib/geo";


// The big answer under the arrow or lane view: what to do right now.
// Follow mode says which way to step and how far; Find mode says which way to head and how far.
export function Headline({ g, waiting, accuracy, follow, blocked = false }: { g: Guidance; waiting: boolean; accuracy: number; follow: boolean; blocked?: boolean }) {
  if (waiting && blocked) return <><div className="label">Location is blocked</div><p className="sub">Allow location for this site in your browser settings, then reload.</p></>;
  if (waiting) return <><div className="label">Waiting for a GPS fix</div><p className="sub">Move to open sky and wait a few seconds.</p></>;
  if (!follow) return <><div className="dist">{fmtDistance(g.distance)}</div><div className="label">Go {g.cardinal}</div>{g.distance > 15 && <p className="sub">Head this way. The left/right lane view starts when you are within 10 m of the line.</p>}</>;
  if (g.beyond) return <><div className="label">Past the {g.beyond} of the cable</div><p className="sub">{fmtDistance(g.distance)} from the cable {g.beyond}.</p></>;
  if (g.side === "on") return <><div className="dist">On line</div><p className="sub">Within GPS accuracy (±{accuracy.toFixed(0)} m)</p></>;
  return <><div className="dist">{g.side === "left" ? "◀" : ""} {fmtDistance(g.distance)} {g.side === "right" ? "▶" : ""}</div><div className="label">Move {g.side}</div></>;
}

type Props = { g: Guidance; distance: number; zone: number; start: Pt; here: Pt; accuracy: number; weakFix: boolean };

// Numbers about your position along the cable, plus warnings and map check links.
export function Details({ g, distance, zone, start, here, accuracy, weakFix }: Props) {
  const far = distance > 500; // chainage along the line means nothing from kilometres away
  const a = toLatLon(zone, start.e, start.n);
  const b = toLatLon(zone, here.e, here.n);
  return (
    <section className="card details details-card" aria-live="polite">
      <div className="sectionhead"><h2 className="h2">Position</h2><span className="count">UTM zone {zone}</span></div>
      {far ? (
        <p className="note">You are {fmtDistance(distance)} from this line. Your position along it (from start / to end) shows here when you are closer.</p>
      ) : (
        <div className="stats">
          <div className="stat"><b>{fmtLength(g.chainage)}</b><span>From start</span></div>
          <div className="stat"><b>{fmtLength(g.remaining)}</b><span>To end</span></div>
          <div className="stat"><b>±{accuracy.toFixed(0)} m</b><span>GPS</span></div>
        </div>
      )}
      {!far && g.bend && (
        <p className="banner bend">
          Next bend in {fmtLength(g.bend.dist)}: turns {g.bend.turn > 0 ? "right" : "left"} {Math.abs(g.bend.turn).toFixed(0)}°
        </p>
      )}
      {weakFix && <p className="banner warn">Accuracy is worse than 5 m, so left and right may flicker. Move to open sky and wait for a better fix.</p>}
      <p className="links">
        Check on map: <a href={mapsLink(a.lat, a.lon)} target="_blank" rel="noreferrer">Cable start</a>
        {" · "}<a href={mapsLink(b.lat, b.lon)} target="_blank" rel="noreferrer">Current position</a>
      </p>
      <p className="safetyline">Guidance only. Confirm with an EM cable locator before any excavation.</p>
    </section>
  );
}
