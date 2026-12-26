// Map backgrounds. To use Google, MapTiler or another provider, change only this list.
// Check each provider's terms and any API key rules before using the app across the company.
export type MapLayer = { name: string; url: string; maxNativeZoom: number; attribution: string };

export const MAP_LAYERS: MapLayer[] = [
  { name: "Satellite", maxNativeZoom: 18, attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" },
  { name: "Street", maxNativeZoom: 19, attribution: "© OpenStreetMap contributors",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png" },
];

// How far out the map may zoom for a layout of this extent in a viewport of
// this size: about one zoom step beyond framing the whole layout, so the
// user can see context but never strand themselves over a whole city with
// the layout as a speck. C057 spans 13.9 x 20.2 km: framing it needs about
// zoom 11.5, so the floor is 11. A 1 km layout floors around 15.
// Metres-per-pixel at zoom z near the UAE (lat ~25) is ~141900 / 2^z.
export function minZoomForExtent(widthM: number, heightM: number, viewW: number, viewH: number): number {
  if (!(widthM > 0) && !(heightM > 0)) return 11;
  const mpp = Math.max(widthM / Math.max(viewW - 60, 1), heightM / Math.max(viewH - 60, 1));
  const fitZoom = Math.log2(141900 / Math.max(mpp, 0.01));
  return Math.min(17, Math.max(11, Math.floor(fitZoom)));
}
