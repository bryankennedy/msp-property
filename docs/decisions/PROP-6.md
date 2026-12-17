### PROP-6 — Link to the county property record from the detail view

**Decision:** The detail view shows a "County record" row. It links to the
county's own page for the parcel, and the `r` key opens it in the browser. It
uses the same OSC 8 hyperlink and key as the Street View link (PROP-5).

| County   | Site                            | URL                                                                                                                         |
| -------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Ramsey   | Beacon, "Property Tax" report   | `https://beacon.schneidercorp.com/Application.aspx?AppID=959&LayerID=18852&PageTypeID=4&PageID=8397&KeyValue=<ParcelID>`    |
| Hennepin | Property Information Search     | `https://www16.co.hennepin.mn.us/pins/pidresult.jsp?pid=<PID digits>`                                                       |

**Why:**
- Each county names one official property search: Ramsey County's "Property
  Tax and Value Lookup" page sends you to Beacon, and Hennepin County's
  "Property information search" page sends you to PINS. Both show value, tax
  and sale history for one parcel.
- Beacon reaches a parcel by `KeyValue`, which is the `ParcelID` in the Ramsey
  data. `AppID=959` and `LayerID=18852` select the Ramsey app and its parcel
  layer. Beacon sits behind a Cloudflare bot check, so no script can test the
  link. The format comes from Ramsey parcel pages that search engines index.
- PINS finds a parcel only by the 13-digit PID with no dashes. The Hennepin
  data writes the PID with dashes (`27-029-24-42-0070`), so the link removes
  them. A request with dashes returns "No records found"; one without them
  returns the parcel.
- A county with no known record site gets no row. A local database can hold
  parcels from other counties.
- The per-county builders sit in one table in `src/links.mjs`, so a new county
  needs one line.
