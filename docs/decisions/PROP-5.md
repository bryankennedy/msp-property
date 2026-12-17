### PROP-5 — Link to Google Street View from the detail view

**Decision:** The detail view shows two Street View rows. Each is an OSC 8
terminal hyperlink to
`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=<lat>,<lng>&heading=<deg>&pitch=0`,
and a key opens it in the default browser:

| Row         | Key | Camera                                                   |
| ----------- | --- | -------------------------------------------------------- |
| Street View | `s` | In the street in front of the house, facing the house    |
| Alley view  | `a` | The same distance behind the house, facing it            |

`src/streetview.mjs` finds the street. `src/links.mjs` builds the links.

**Why the camera does not stand on the parcel:**
- The parcel's coordinates are the middle of the lot. On a city block, the
  street in front and the alley behind are about the same distance from that
  point. `map_action=pano` opens the panorama nearest the viewpoint, so the
  first version often showed the alley. Its heading was also Google's choice,
  not the house.
- The fix uses the address. Parcels on the same street with the other number
  parity (odd against even) face the house across the street, so the street
  runs between the two rows. The code takes the nearest houses on each side,
  fits the line of the street through them, and puts the viewpoint halfway
  across. The heading points from there to the house. The other side of the
  house, at the same distance, gives the alley view.
- This needs no API key and no network request: the neighbours come from the
  local database through the trigram address index, in about 3 ms.
- The address street decides the front, so a corner lot faces the street its
  address is on.

**Limits:**
- Nothing in the data says whether an alley exists or has imagery. With none,
  Google opens the nearest other panorama, often the front street again. The
  alley row stays, because the link costs nothing and the user asked for it
  where it exists.
- A house with no opposite-parity neighbours within 200 house numbers (a park
  or a lake across the street, say) gets the old link: the middle of the lot
  and no heading. It shows no alley row. The same applies when the gap to the
  other row is less than 15 m or more than 150 m, since that is not a street.
- A record with no coordinates gets a Google Maps search for its site address
  (`/maps/search/?api=1&query=`). Street View needs a point, so this opens the
  place, and its photo opens Street View with one more click. A record with no
  house number gets no Street View row. Washington County data, on its own
  branch, has no coordinates today.
- The Street View Image Metadata API can say where the nearest panorama is,
  but it needs a Google API key and a request for each record. That breaks the
  rule that the TUI uses no network after the download.

**Other choices:**
- OSC 8 shows a short label in place of a long URL, so the line does not wrap.
  iTerm2, Terminal.app, kitty, WezTerm and Windows Terminal support it. A
  terminal without it shows the label only, so the keys give every terminal a
  way to open the links.
- Mouse reporting is off in the detail view (PROP-2), so the terminal itself
  receives the click on a hyperlink.
- `App` takes an `openUrl` prop, so the smoke test checks the keys with a spy
  and never starts a browser.
