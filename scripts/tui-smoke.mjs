#!/usr/bin/env bun
// Headless smoke test of the TUI: render the App, type an owner name, navigate,
// open a record, and go back — asserting expected text appears at each step.
// Run with: bun run scripts/tui-smoke.mjs

import React from "react";
import { render } from "ink-testing-library";
import { App } from "../src/cli.jsx";
import { totalCount } from "../src/db.mjs";
import { recordLinks } from "../src/links.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function assert(cond, msg) {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failures++;
}

// Links open through this spy, not the real browser.
const openedUrls = [];
const openUrl = (url) => openedUrls.push(url);
const { lastFrame, stdin } = render(React.createElement(App, { total: totalCount(), openUrl }));
await sleep(50); // let the component mount before sending input

// 1. header renders
assert(/Ramsey \+ Hennepin County, MN — Parcel Search/.test(lastFrame()), "header renders");

// 2. type an owner query
stdin.write("flex holding");
await sleep(250); // wait past the 100ms debounce

const afterSearch = lastFrame();
assert(/FLEX HOLDING LLC/.test(afterSearch), "search shows FLEX HOLDING LLC result");
assert(/match/.test(afterSearch), "shows match count footer");
assert(/County/.test(afterSearch), "results list shows the County column");
assert(/Ramsey/.test(afterSearch), "results are tagged with a county");

// 3. open the highlighted record with Enter
stdin.write("\r");
await sleep(100);
const detail = lastFrame();
assert(/County\s+Ramsey County/.test(detail), "detail view shows County");
assert(/Parcel ID/.test(detail), "detail view shows Parcel ID label");
assert(/Est\. value/.test(detail), "detail view shows Est. value");
assert(/Land use/.test(detail), "detail view shows Land use");

// 3b. links out of the detail view (PROP-5, PROP-6). Each is an OSC 8 terminal
// hyperlink, and a key opens it.
const OSC8 = /\x1b\]8;;([^\x07]*)\x07/g;
const linkUrls = [...detail.matchAll(OSC8)].map((m) => m[1]).filter(Boolean);
const plain = detail.replace(OSC8, "");
assert(
  /Street View\s+Google Street View, front\s+s to open/.test(plain),
  "detail view shows the front Street View link",
);
assert(
  /Alley view\s+Google Street View, back\s+a to open/.test(plain),
  "detail view shows the back (alley) Street View link",
);
// Both views stand off the parcel and face it: the front from the street, the
// back from the other side, so their headings differ by 180 degrees.
const PANO =
  /^https:\/\/www\.google\.com\/maps\/@\?api=1&map_action=pano&viewpoint=-?[\d.]+,-?[\d.]+&heading=(\d+)&pitch=0$/;
const headings = linkUrls
  .map((u) => PANO.exec(u)?.[1])
  .filter(Boolean)
  .map(Number);
assert(headings.length === 2, "front and back links carry a viewpoint and a heading");
assert(
  Math.abs((Math.abs(headings[0] - headings[1]) % 360) - 180) <= 1,
  `front and back face each other (${headings.join(" / ")})`,
);
assert(
  plain.split("\n").every((l) => l.length <= 100),
  "no detail line is wider than the terminal",
);
stdin.write("s");
await sleep(50);
assert(
  openedUrls.length === 1 && /map_action=pano/.test(openedUrls[0]),
  "s opens Street View in the browser",
);
assert(/Opened Street View in your browser/.test(lastFrame()), "detail view confirms the open");
stdin.write("a");
await sleep(50);
assert(
  openedUrls.length === 2 && openedUrls[1] !== openedUrls[0] && PANO.test(openedUrls[1]),
  "a opens the back view in the browser",
);
assert(
  /County record\s+Ramsey County property record\s+r to open/.test(plain),
  "detail view shows the county record link",
);
const ramseyId = plain.match(/Parcel ID\s+(\S+)/)?.[1];
stdin.write("r");
await sleep(50);
assert(
  openedUrls.at(-1) ===
    "https://beacon.schneidercorp.com/Application.aspx?AppID=959&LayerID=18852&PageTypeID=4&PageID=8397&KeyValue=" +
      ramseyId,
  `r opens the Ramsey Beacon record for ${ramseyId}`,
);

// 4. go back to results with Escape
stdin.write("\x1b");
await sleep(100);
assert(/FLEX HOLDING LLC/.test(lastFrame()), "Esc returns to results list");

// 4b. the mouse (PROP-2): terminals report a click as "\x1b[<button;col;rowM",
// 1-based. Results start on the seventh line; click the second one and its
// record opens.
const resultLines = lastFrame().split("\n");
const secondRow = resultLines[7];
assert(/^ {2}\S/.test(secondRow), "a second result row sits on screen row 8");
const secondAddr = secondRow.slice(2 + 9 + 1 + 30 + 1, 2 + 9 + 1 + 30 + 1 + 24).trim();
stdin.write("\x1b[<65;10;8M\x1b[<65;10;8M"); // wheel down twice, in one chunk
await sleep(50);
assert(/^› /.test(lastFrame().split("\n")[8]), "wheel down moves the selection");
stdin.write("\x1b[<64;10;8M"); // wheel up
await sleep(50);
assert(/^› /.test(lastFrame().split("\n")[7]), "wheel up moves the selection back");
assert(
  /Owner name:\s+flex holding\s*$/m.test(lastFrame()),
  "mouse input never lands in the search box",
);
stdin.write("\x1b[<0;20;3M\x1b[<0;20;3m"); // click the search box: nothing opens
await sleep(50);
assert(/Searching by/.test(lastFrame()), "clicking outside the results opens nothing");
stdin.write("\x1b[<0;20;8M");
await sleep(100);
const clicked = lastFrame();
assert(/Parcel ID/.test(clicked), "clicking a result opens its record");
const siteLine = clicked.split("\n").find((l) => l.startsWith("Site address")) ?? "";
assert(
  siteLine.slice(16).startsWith(secondAddr),
  `clicked record is the one clicked (${secondAddr})`,
);
stdin.write("\x1b[<0;20;8m"); // the release lands in the detail view and is ignored
await sleep(50);
assert(/Parcel ID/.test(lastFrame()), "a stray release in the detail view does nothing");
stdin.write("\x1b");
await sleep(100);

// 5. toggle to address search with Tab and query a site address
stdin.write("\t");
await sleep(50);
assert(
  /Searching by/.test(lastFrame()) && /address/.test(lastFrame()),
  "Tab switches to address search",
);
// clear the previous owner query with a burst of backspaces in one chunk — how a
// held-down key arrives from a real terminal
stdin.write("\x7f".repeat("flex holding".length));
await sleep(50);
assert(
  /Address:\s+e\.g\./.test(lastFrame()),
  "one-chunk backspace burst fully clears the search box",
);
stdin.write("labore rd");
await sleep(250); // wait past the 100ms debounce
const afterAddr = lastFrame();
assert(/LABORE RD/.test(afterAddr), "address search (Ramsey) shows LABORE RD result");
assert(/match/.test(afterAddr), "address search shows match count footer");

// 6. address search that only Hennepin can answer (Minneapolis is in Hennepin)
// separate backspaces with no pause, so they land before a re-render
for (let i = 0; i < "labore rd".length; i++) stdin.write("\x7f");
await sleep(50);
assert(
  /Address:\s+e\.g\./.test(lastFrame()),
  "rapid separate backspaces fully clear the search box",
);
stdin.write("nicollet ave minneapolis");
await sleep(250);
const afterHenn = lastFrame();
assert(/NICOLLET AVE/.test(afterHenn), "address search finds Hennepin (Minneapolis) parcels");
assert(/Hennepin/.test(afterHenn), "Hennepin results are tagged Hennepin");
stdin.write("\r");
await sleep(100);
const hennDetail = lastFrame().replace(OSC8, "");
const hennId = hennDetail.match(/Parcel ID\s+(\S+)/)?.[1] ?? "";
assert(
  /County record\s+Hennepin County property record/.test(hennDetail),
  "Hennepin detail view shows the county record link",
);
stdin.write("R"); // the link keys ignore case
await sleep(50);
assert(
  openedUrls.at(-1) ===
    "https://www16.co.hennepin.mn.us/pins/pidresult.jsp?pid=" + hennId.replace(/-/g, ""),
  `r opens the Hennepin PINS record for ${hennId}, without dashes`,
);
stdin.write("\x1b");
await sleep(100);

// 7. a long result list must not scroll the search box away (PROP-1). The test
// stdout is 100 columns with no rows, so the app budgets for a 24-line terminal;
// Ink scrolls the screen once a frame reaches that height.
const lines = afterHenn.split("\n");
assert(lines.length < 24, `long result list fits the terminal (${lines.length} < 24 lines)`);
assert(/^Address:/.test(lines[2]), "search box stays on the third line");
assert(
  lines.every((l) => l.length <= 100),
  "no line is wider than the terminal",
);
stdin.write(" and a very long tail that runs well past the edge of the terminal window");
await sleep(250);
const longLines = lastFrame().split("\n");
assert(
  /^Address:/.test(longLines[2]) && /window\s*$/.test(longLines[2]),
  "long query scrolls sideways on one line, cursor in view",
);
assert(/Searching by/.test(longLines[3]), "long query does not wrap onto the next line");

// 8. a record with no coordinates (a county whose data has none) still gets a
// Street View row: a Google Maps search for its address. The address is
// fictional.
const noCoords = recordLinks({
  County: "Elsewhere",
  SiteAddress: "123 EXAMPLE ST N",
  SiteCityName: "SAMPLETON",
  SiteZIP5: "55000",
});
assert(
  noCoords.length === 1 &&
    noCoords[0].key === "s" &&
    noCoords[0].url ===
      "https://www.google.com/maps/search/?api=1&query=123%20EXAMPLE%20ST%20N%2C%20SAMPLETON%2C%20MN%2055000",
  "a record with no coordinates links to a Maps search for its address",
);
assert(
  recordLinks({ County: "Elsewhere", SiteAddress: "0 EXAMPLE ST" }).length === 0,
  "a record with no coordinates and no house number gets no Street View row",
);

console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
