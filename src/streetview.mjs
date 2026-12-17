// PROP-5: point Street View at the front of a parcel, not the alley behind it.
//
// A parcel's coordinates are the middle of the lot. On a city block the street
// in front and the alley behind are about the same distance from it, so Google,
// which opens the panorama nearest the viewpoint, can pick the alley. The fix
// uses the parcels on the same street. Houses with the other number parity
// (odd against even) face them across the street, so the street runs between
// the two rows. The camera goes to the middle of the street, in front of the
// house, and turns to face it.

const M_PER_DEG_LAT = 111_320;

// "1783 1/2 COUNTY ROAD E E UNIT 43" -> { number: 1783, street: "COUNTY ROAD E E" }
const ADDRESS = /^(\d+)(?:\s+1\/2|[A-Z])?\s+(.+?)(?:\s+(?:UNIT|APT|STE)\s.*|\s*#.*)?$/;

export function parseAddress(siteAddress) {
  const m = ADDRESS.exec(String(siteAddress ?? "").trim());
  if (!m) return null;
  const number = Number(m[1]);
  return number > 0 ? { number, street: m[2] } : null;
}

// Projects lat/lng to metres east (x) and north (y) of an origin. Fine over the
// few hundred metres the neighbours cover.
function projector(lat0, lng0) {
  const mPerDegLng = M_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);
  return {
    toXY: (lat, lng) => ({ x: (lng - lng0) * mPerDegLng, y: (lat - lat0) * M_PER_DEG_LAT }),
    toLatLng: ({ x, y }) => ({ lat: lat0 + y / M_PER_DEG_LAT, lng: lng0 + x / mPerDegLng }),
  };
}

const mean = (pts) => {
  const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  return { x, y, d: Math.hypot(x, y) };
};

// Direction of the street: the main axis of each row of houses, with each row
// centred on its own mean so the gap between the rows does not tilt it.
function streetAxis(rows) {
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const row of rows) {
    if (row.length < 2) continue;
    const c = mean(row);
    for (const p of row) {
      sxx += (p.x - c.x) ** 2;
      syy += (p.y - c.y) ** 2;
      sxy += (p.x - c.x) * (p.y - c.y);
    }
  }
  if (sxx + syy === 0) return null;
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

// A viewpoint at `p` (metres from the parcel), facing the parcel. The heading
// is in degrees clockwise from north, as Google expects.
function viewpoint(p, toLatLng) {
  const heading = ((Math.atan2(-p.x, -p.y) * 180) / Math.PI + 360) % 360;
  return { ...toLatLng(p), heading: Math.round(heading) % 360 };
}

// Where to stand to look at parcel `r`, from `neighbours`: parcels on the same
// street with { number, lat, lng }. Returns { front, rear }, each a viewpoint
// { lat, lng, heading } with the compass heading from it to the parcel.
//
// `front` is in the street. `rear` is the same distance behind the parcel,
// where a city block has its alley. Nothing in the data says whether an alley
// is there; with no imagery behind, Google opens the nearest street instead.
// Returns null when the neighbours do not show where the street is.
export function streetViews(r, neighbours) {
  const self = parseAddress(r?.SiteAddress);
  const lat0 = Number(r?.Latitude);
  const lng0 = Number(r?.Longitude);
  if (!self || !Number.isFinite(lat0) || !Number.isFinite(lng0)) return null;

  const { toXY, toLatLng } = projector(lat0, lng0);
  let same = [];
  let across = [];
  for (const n of neighbours ?? []) {
    const p = toXY(Number(n.lat), Number(n.lng));
    p.d = Math.hypot(p.x, p.y);
    if (!Number.isFinite(p.d) || p.d < 1) continue; // this parcel, or a unit in it
    (n.number % 2 === self.number % 2 ? same : across).push(p);
  }
  if (across.length === 0) return null;
  // Only the nearest houses on each side, so a street that curves further on
  // does not bend the line here.
  const nearest = (pts, k) => pts.sort((a, b) => a.d - b.d).slice(0, k);
  same = [{ x: 0, y: 0 }, ...nearest(same, 5)];
  across = nearest(across, 4);

  // With too few houses to show the street's line, face the other row head-on.
  const m = mean(across);
  const axis = streetAxis([same, across]) ?? { x: -m.y / m.d, y: m.x / m.d };
  const normal = { x: -axis.y, y: axis.x };

  // How far the other row sits from this house, across the street. The street
  // runs halfway between. A gap outside a normal street width means the
  // "other row" is something else, so give up rather than guess.
  const gap = m.x * normal.x + m.y * normal.y;
  if (Math.abs(gap) < 15 || Math.abs(gap) > 150) return null;

  const front = { x: (normal.x * gap) / 2, y: (normal.y * gap) / 2 };
  const rear = { x: -front.x, y: -front.y };
  return { front: viewpoint(front, toLatLng), rear: viewpoint(rear, toLatLng) };
}
