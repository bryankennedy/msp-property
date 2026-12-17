// Links out of the detail view: build a web address for a parcel, show it as a
// terminal hyperlink, and open it in the browser.

import { spawn } from "node:child_process";
import { parseAddress } from "./streetview.mjs";

const has = (v) => v != null && String(v).trim() !== "";

// OSC 8 terminal hyperlink: the terminal shows `text` and opens `url` on click
// (Cmd+click in iTerm2 and Terminal.app). A terminal without OSC 8 shows `text`
// only, so every link also has a key that opens it.
export const hyperlink = (text, url) => `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`;

// Open `url` in the default browser. Fire and forget: a missing opener only
// means nothing opens, so the TUI never crashes on it.
export function openUrl(url) {
  const [cmd, ...args] =
    process.platform === "darwin"
      ? ["open", url]
      : process.platform === "win32"
        ? // not `cmd /c start`: cmd reads each "&" in the URL as a new command
          ["rundll32", "url.dll,FileProtocolHandler", url]
        : ["xdg-open", url];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    // no opener on this machine
  }
}

// PROP-5: Google Street View. The Maps URLs API opens the panorama nearest the
// viewpoint and turns the camera to the heading. `view` comes from
// streetViews() in streetview.mjs. With no view, the link falls back to the
// middle of the parcel and Google's own heading, which can show the alley.
export function streetViewUrl(r, view) {
  const base = "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=";
  if (view)
    return `${base}${view.lat.toFixed(6)},${view.lng.toFixed(6)}&heading=${view.heading}&pitch=0`;
  if (!has(r?.Latitude) || !has(r?.Longitude)) return null;
  const lat = Number(r.Latitude);
  const lng = Number(r.Longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `${base}${lat},${lng}`;
}

// A Google Maps search for the parcel's site address, for a record with no
// coordinates. Street View needs a point, so this opens the place instead, and
// its photo opens Street View with one more click.
export function mapsSearchUrl(r) {
  if (!parseAddress(r?.SiteAddress)) return null; // no house number to find
  const place = [r.SiteAddress.trim(), r.SiteCityName, ["MN", r.SiteZIP5].filter(has).join(" ")]
    .filter(has)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

// PROP-6: the county's own property record for the parcel, with its assessed
// value, tax and sale history. Each county has its own site and ID format.
const COUNTY_RECORD = {
  // Ramsey: the Beacon "Property Tax" report, keyed by the ParcelID as is.
  Ramsey: (id) =>
    "https://beacon.schneidercorp.com/Application.aspx?AppID=959&LayerID=18852&PageTypeID=4&PageID=8397&KeyValue=" +
    encodeURIComponent(id),
  // Hennepin: Property Information Search (PINS). It wants the 13-digit PID
  // without the dashes that the GIS data has, and finds nothing with them.
  Hennepin: (id) =>
    "https://www16.co.hennepin.mn.us/pins/pidresult.jsp?pid=" + id.replace(/\D/g, ""),
};

export function countyRecordUrl(r) {
  const build = COUNTY_RECORD[r?.County];
  return build && has(r.ParcelID) ? build(String(r.ParcelID).trim()) : null;
}

// The links the detail view shows for record `r`, each with the key that opens
// it. `views` is the { front, rear } from streetViews(), or null. A link with no
// URL (no coordinates, say) is left out.
export function recordLinks(r, views = null) {
  if (!r) return [];
  const pano = streetViewUrl(r, views?.front);
  return [
    pano
      ? {
          key: "s",
          label: "Street View",
          text: views ? "Google Street View, front" : "Google Street View",
          url: pano,
        }
      : {
          key: "s",
          label: "Street View",
          text: "Google Maps, by address (no coordinates)",
          url: mapsSearchUrl(r),
        },
    {
      key: "a",
      label: "Alley view",
      text: "Google Street View, back",
      url: views ? streetViewUrl(r, views.rear) : null,
    },
    {
      key: "r",
      label: "County record",
      text: `${r.County} County property record`,
      url: countyRecordUrl(r),
    },
  ].filter((l) => l.url);
}
