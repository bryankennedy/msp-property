#!/usr/bin/env bun
// Ramsey County, MN — Parcel Search (local TUI)
// Search attributed parcels by property owner / taxpayer name, view the record.
//
// Run with:  bun run search   (or ./src/cli.jsx)

import React, { useState, useEffect, useMemo, useReducer } from "react";
import { render, Box, Text, useApp, useInput, useStdout } from "ink";
import { searchByOwner, searchByAddress, getByRowid, streetViewsFor, totalCount } from "./db.mjs";
import { hyperlink, openUrl as openInBrowser, recordLinks } from "./links.mjs";

// ---------- formatting helpers ----------
const usd = (v) =>
  v == null || v === ""
    ? "—"
    : Number(v).toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      });
const num = (v) => (v == null || v === "" ? "—" : Number(v).toLocaleString("en-US"));
const txt = (v) => (v == null || String(v).trim() === "" ? "—" : String(v).trim());
const has = (v) => v != null && String(v).trim() !== "";
const date = (v) => (has(v) ? String(v).slice(0, 10) : "—");

// ---------- detail view ----------
function Row({ label, value }) {
  return (
    <Box>
      <Box width={16}>
        <Text color="gray">{label}</Text>
      </Box>
      <Text>{value}</Text>
    </Box>
  );
}

function Detail({ record: r, links, opened }) {
  if (!r) return <Text color="red">Record not found.</Text>;

  const owner = [r.OwnerName1, r.OwnerName2].filter(has).join("  •  ");
  const taxpayer = [r.TaxName1, r.TaxName2].filter(has).join("  •  ");
  const taxAddr = [r.TaxAddress1, r.TaxAddress2, r.TaxCityStateZIP].filter(has).join(", ");
  const site = [r.SiteAddress, [r.SiteCityName, r.SiteZIP5].filter(has).join(" ")]
    .filter(has)
    .join(", ");
  const structure = [r.StructureDescription, r.DwellingType].filter(has).join(" / ");

  return (
    <Box flexDirection="column" marginTop={1}>
      <Text bold color="cyan">
        {txt(r.OwnerName)}
        <Text color="gray">{has(r.County) ? `   — ${r.County} County` : ""}</Text>
      </Text>
      <Box flexDirection="column" marginTop={1}>
        <Row label="County" value={has(r.County) ? `${r.County} County` : "—"} />
        <Row label="Parcel ID" value={txt(r.ParcelID)} />
        <Row label="Owner" value={owner || "—"} />
        <Row label="Ownership" value={txt(r.OwnershipCategory)} />
        <Row label="Site address" value={site || "—"} />
        <Row label="Taxpayer" value={taxpayer || "—"} />
        <Row label="Tax mailing" value={taxAddr || "—"} />
        <Row label="Land use" value={txt(r.LandUseCodeDescription)} />
        <Row
          label="Structure"
          value={
            (structure || "—") +
            (has(r.YearBuilt) ? `   built ${r.YearBuilt}` : "") +
            (has(r.BedRoom) ? `   ${r.BedRoom} bd` : "") +
            (has(r.LivingAreaSquareFeet) ? `   ${num(r.LivingAreaSquareFeet)} sqft` : "")
          }
        />
        <Row
          label="Lot size"
          value={
            (has(r.ParcelAcresDeed) ? `${r.ParcelAcresDeed} ac` : "—") +
            (has(r.ParcelSquareFeet) ? `   (${num(r.ParcelSquareFeet)} sqft)` : "")
          }
        />
        <Row
          label="Est. value"
          value={`${usd(r.EMVTotal)}  (land ${usd(r.EMVLand)} + bldg ${usd(r.EMVBuilding)})`}
        />
        <Row
          label="Total tax"
          value={`${usd(r.TotalTax)}${has(r.TaxYear) ? `  (${r.TaxYear})` : ""}`}
        />
        <Row label="Last sale" value={`${date(r.LastSaleDate)}   ${usd(r.SalePrice)}`} />
        <Row label="Coordinates" value={has(r.Latitude) ? `${r.Latitude}, ${r.Longitude}` : "—"} />
        {links.map((l) => (
          <Row
            key={l.key}
            label={l.label}
            value={
              <>
                <Text color="blue" underline>
                  {hyperlink(l.text, l.url)}
                </Text>
                <Text color="gray">{`   ${l.key} to open`}</Text>
              </>
            }
          />
        ))}
      </Box>
      <Box marginTop={1}>
        <Text color="gray">
          {opened ? `Opened ${opened} in your browser · ` : ""}
          {links.map((l) => `${l.key} ${l.label} · `).join("")}Esc / ← back to results · Ctrl+C quit
        </Text>
      </Box>
    </Box>
  );
}

// ---------- results list ----------
// First row of the window around the selection, so the list fits the terminal.
function windowStart(selected, count, windowSize) {
  const half = Math.floor(windowSize / 2);
  const end = Math.min(count, Math.max(0, selected - half) + windowSize);
  return Math.max(0, end - windowSize);
}

function Results({ rows, selected, windowSize }) {
  if (rows.length === 0) {
    return (
      <Box marginTop={1}>
        <Text color="gray">No matches. Keep typing an owner or taxpayer name…</Text>
      </Box>
    );
  }
  const start = windowStart(selected, rows.length, windowSize);
  const view = rows.slice(start, start + windowSize);

  return (
    <Box flexDirection="column" marginTop={1}>
      <Text color="gray" dimColor wrap="truncate-end">
        {"  "}
        {"County".padEnd(9)} {"Owner".padEnd(30)} {"Site address".padEnd(24)} {"City".padEnd(16)}{" "}
        {"Est. value".padStart(12)}
      </Text>
      {view.map((row, i) => {
        const idx = start + i;
        const active = idx === selected;
        return (
          <Box key={row.rowid}>
            <Text color={active ? "cyan" : undefined} inverse={active} wrap="truncate-end">
              {active ? "› " : "  "}
              {txt(row.County).padEnd(9).slice(0, 9)} {txt(row.OwnerName).padEnd(30).slice(0, 30)}{" "}
              {txt(row.SiteAddress).padEnd(24).slice(0, 24)}{" "}
              {txt(row.SiteCityName).padEnd(16).slice(0, 16)} {usd(row.EMVTotal).padStart(12)}
            </Text>
          </Box>
        );
      })}
      <Box marginTop={1}>
        <Text color="gray" wrap="truncate-end">
          {rows.length} match{rows.length === 1 ? "" : "es"}
          {rows.length >= 200 ? " (showing first 200 — refine search)" : ""} · ↑↓ move · Enter or
          click open · Ctrl+C quit
        </Text>
      </Box>
    </Box>
  );
}

// ---------- search box ----------
// A small line editor in place of ink-text-input. Ink treats each stdin chunk as
// one key, so a held-down backspace can arrive as "\x7f\x7f\x7f" — which Ink
// doesn't recognize, and TextInput inserted as invisible characters. TextInput
// also read stale state for keys that landed before a re-render, dropping them.
// A reducer that walks every byte of the chunk avoids both.
function editLine({ value, cursor }, { input, key }) {
  if (key.leftArrow) return { value, cursor: Math.max(0, cursor - 1) };
  if (key.rightArrow) return { value, cursor: Math.min(value.length, cursor + 1) };
  if (key.backspace || key.delete) input = "\x7f";
  for (const ch of input) {
    if (ch === "\x7f" || ch === "\b") {
      if (cursor > 0) {
        value = value.slice(0, cursor - 1) + value.slice(cursor);
        cursor--;
      }
    } else if (ch >= " ") {
      value = value.slice(0, cursor) + ch + value.slice(cursor);
      cursor += ch.length;
    }
  }
  return { value, cursor };
}

// Always one line: when the query outgrows the width, scroll it sideways to keep
// the cursor in view rather than wrapping, so the results below never shift.
function SearchBox({ value, cursor, placeholder, width }) {
  if (!value) {
    return (
      <Text wrap="truncate-end">
        <Text inverse>{placeholder[0]}</Text>
        <Text color="gray">{placeholder.slice(1)}</Text>
      </Text>
    );
  }
  const start = Math.max(0, cursor - (width - 1));
  const shown = value.slice(start, start + width);
  const at = cursor - start;
  return (
    <Text wrap="truncate-end">
      {shown.slice(0, at)}
      <Text inverse>{shown[at] ?? " "}</Text>
      {shown.slice(at + 1)}
    </Text>
  );
}

// ---------- mouse ----------
// SGR mouse reporting: the terminal sends each button press as
// "\x1b[<button;column;rowM" ("m" on release), 1-based from the top-left of the
// screen. Ink strips the leading escape and hands the rest to useInput as text,
// several events to a chunk when they arrive fast (the wheel). While reporting is
// on, the terminal's own drag-to-select needs a modifier (Shift, or Option in
// iTerm/Terminal.app), so it stays off in the detail view, where you'd copy a
// parcel ID.
const MOUSE_ON = "\x1b[?1000h\x1b[?1006h";
const MOUSE_OFF = "\x1b[?1000l\x1b[?1006l";
const MOUSE_CHUNK = /^(?:\x1b?\[<\d+;\d+;\d+[Mm])+$/;
const MOUSE_EVENT = /\[<(\d+);(\d+);(\d+)([Mm])/g;
const LEFT_BUTTON = 0;
const WHEEL_UP = 64;
const WHEEL_DOWN = 65;

// The mouse events in an input chunk, or null when the chunk isn't mouse input.
function parseMouse(input) {
  if (!MOUSE_CHUNK.test(input)) return null;
  return [...input.matchAll(MOUSE_EVENT)].map(([, button, x, y, end]) => ({
    button: Number(button),
    x: Number(x),
    y: Number(y),
    press: end === "M",
  }));
}

// Mouse reporting on while `active`; off again when it isn't, or on unmount.
function useMouseReporting(active) {
  const { stdout } = useStdout();
  useEffect(() => {
    if (!active || !stdout?.isTTY) return;
    stdout.write(MOUSE_ON);
    return () => stdout.write(MOUSE_OFF);
  }, [active, stdout]);
}

// Terminal size that re-renders the app when the window is resized.
function useTerminalSize() {
  const { stdout } = useStdout();
  const read = () => ({ rows: stdout?.rows || 24, columns: stdout?.columns || 80 });
  const [size, setSize] = useState(read);
  useEffect(() => {
    if (!stdout) return;
    const onResize = () => setSize(read());
    stdout.on("resize", onResize);
    return () => stdout.off("resize", onResize);
  }, [stdout]);
  return size;
}

// ---------- app ----------
export function App({ total, openUrl = openInBrowser }) {
  const { exit } = useApp();
  const { rows: termRows, columns: termCols } = useTerminalSize();
  const [{ value: query, cursor }, edit] = useReducer(editLine, { value: "", cursor: 0 });
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState("search"); // "search" | "detail"
  const [searchBy, setSearchBy] = useState("owner"); // "owner" | "address"
  const [detailRowid, setDetailRowid] = useState(null);
  const [opened, setOpened] = useState(null); // label of the last link opened
  const record = useMemo(
    () => (detailRowid == null ? null : getByRowid(detailRowid)),
    [detailRowid],
  );
  const links = useMemo(() => recordLinks(record, record && streetViewsFor(record)), [record]);

  // How many result rows fit. Every line in search mode is held to one terminal
  // line, so the budget is exact: title, blank, search box, "Searching by", blank,
  // column header, blank, footer = 8 lines. Ink clears and scrolls the screen once
  // output reaches the terminal height, which pushed the search box off the top,
  // so stay one line under it.
  const windowSize = Math.max(1, termRows - 1 - 8);
  // Screen row of the first result: title, blank, search box, "Searching by",
  // blank, column header come first. Holds because launch clears the screen and
  // homes the cursor, so the app's first line is the screen's first row.
  const resultsTop = 7;

  useMouseReporting(mode === "search");

  // debounced search on query / field change
  useEffect(() => {
    const id = setTimeout(() => {
      const search = searchBy === "address" ? searchByAddress : searchByOwner;
      const r = query.trim() ? search(query, 200) : [];
      setRows(r);
      setSelected(0);
    }, 100);
    return () => clearTimeout(id);
  }, [query, searchBy]);

  useInput((input, key) => {
    if (key.ctrl && input === "c") {
      exit();
      return;
    }
    const mouse = parseMouse(input);
    if (mode === "detail") {
      if (mouse) return;
      if (key.escape || key.leftArrow) {
        setMode("search");
        setOpened(null);
        return;
      }
      const link = !key.ctrl && !key.meta && links.find((l) => l.key === input.toLowerCase());
      if (link) {
        openUrl(link.url);
        setOpened(link.label);
      }
      return;
    }
    if (mouse) {
      for (const { button, y, press } of mouse) {
        if (button === WHEEL_DOWN) setSelected((s) => Math.min(rows.length - 1, s + 1));
        else if (button === WHEEL_UP) setSelected((s) => Math.max(0, s - 1));
        else if (button === LEFT_BUTTON && press) {
          const start = windowStart(selected, rows.length, windowSize);
          const offset = y - resultsTop;
          const idx = start + offset;
          if (offset >= 0 && offset < windowSize && rows[idx]) {
            setSelected(idx);
            setDetailRowid(rows[idx].rowid);
            setMode("detail");
            return;
          }
        }
      }
      return;
    }
    // search mode navigation
    if (key.tab) {
      setSearchBy((f) => (f === "owner" ? "address" : "owner"));
    } else if (key.downArrow) {
      setSelected((s) => Math.min(rows.length - 1, s + 1));
    } else if (key.upArrow) {
      setSelected((s) => Math.max(0, s - 1));
    } else if (key.return) {
      if (rows[selected]) {
        setDetailRowid(rows[selected].rowid);
        setMode("detail");
      }
    } else {
      edit({ input, key });
    }
  });

  return (
    <Box flexDirection="column">
      <Text wrap="truncate-end">
        <Text bold color="green">
          Ramsey + Hennepin County, MN — Parcel Search
        </Text>
        <Text color="gray"> ({total.toLocaleString()} parcels)</Text>
      </Text>

      {mode === "search" ? (
        <>
          <Box marginTop={1}>
            <Text>{searchBy === "address" ? "Address:    " : "Owner name: "}</Text>
            <SearchBox
              value={query}
              cursor={cursor}
              width={Math.max(1, termCols - 12)}
              placeholder={
                searchBy === "address"
                  ? "e.g. 1930 rice st  /  labore rd"
                  : "e.g. smith  /  flex holding"
              }
            />
          </Box>
          <Box>
            <Text color="gray" wrap="truncate-end">
              Searching by{" "}
              <Text color="cyan" bold>
                {searchBy === "address" ? "address" : "owner name"}
              </Text>{" "}
              · Tab to search by {searchBy === "address" ? "owner name" : "address"}
            </Text>
          </Box>
          <Results rows={rows} selected={selected} windowSize={windowSize} />
        </>
      ) : (
        <Detail record={record} links={links} opened={opened} />
      )}
    </Box>
  );
}

// Auto-launch only when run directly (not when imported by tests).
if (import.meta.main) {
  const total = totalCount();
  if (process.stdout.isTTY) {
    // start at the top-left so mouse rows map onto the layout (see resultsTop)
    process.stdout.write("\x1b[2J\x1b[H");
    // never leave the terminal reporting the mouse, even on a crash
    process.on("exit", () => process.stdout.write(MOUSE_OFF));
  }
  render(<App total={total} />);
}
