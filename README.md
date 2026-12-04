# Pet Relief Finder

A small phone app (an installable web app) that helps travelers with pets or service animals find the nearest pet relief area at an airport. Tap **Find nearest relief area**, say where you are (for example, "past security in Airside C"), and the closest relief areas appear, best match first. Each one shows in large text whether it is **before or after security**.

There is no server, no account and no tracking: it's a handful of plain files you can host for free.

---

## The one file you'll edit: `data/relief-areas.json`

All relief-area information lives in **`data/relief-areas.json`**. Everything else is the app itself, and you never need to touch it to add or change locations.

| File or folder | What it is | Edit it? |
|---|---|---|
| `data/relief-areas.json` | **The relief areas.** Instructions are at the top of the file. | **Yes** |
| `data/relief-area-TEMPLATE.json` | Blank blocks to copy, with every field explained. The app never reads it. | Copy from it |
| `check-data.html` | Open it in the browser after each edit. It lists mistakes in plain English. | No |
| `data/airports.json` | About 4,000 airports worldwide with their locations (from OurAirports). | No (see *Updating the airport list*) |
| `index.html`, `css/`, `js/` | The app's page, look and code. | No |
| `service-worker.js`, `manifest.webmanifest`, `icons/` | Offline support, home-screen install, icons. | No |
| `tools/` | Optional helper scripts that rebuild the airport list and icons. | No |
| `.nojekyll` | Tells GitHub Pages to publish the files exactly as they are. | No |

---

## Run it on your computer

Browsers won't run the app when you double-click `index.html`, so you start a tiny local web server. It's one command.

1. **Install Python** (free) from [python.org/downloads](https://www.python.org/downloads/). On Windows, tick **"Add python.exe to PATH"** on the first installer screen.
2. **Open a terminal in the app's folder.** On Windows, open the `Pet Relief Area` folder in File Explorer, click the address bar, type `powershell` and press Enter.
3. **Start the server:**
   ```powershell
   python -m http.server 8000
   ```
4. **Open the app:** go to [http://localhost:8000](http://localhost:8000) in Chrome, Edge, Firefox or Safari.
5. **Pretend you're at an airport.** Your computer's location is rough, so add `?at=latitude,longitude` to the address and then tap **Find nearest relief area**:
   - Tampa (TPA): [http://localhost:8000/?at=27.9772,-82.5311](http://localhost:8000/?at=27.9772,-82.5311)
   - Atlanta (ATL): [http://localhost:8000/?at=33.6407,-84.4277](http://localhost:8000/?at=33.6407,-84.4277)
   - Dallas Fort Worth (DFW): [http://localhost:8000/?at=32.8998,-97.0403](http://localhost:8000/?at=32.8998,-97.0403)
   - Far from any airport: [http://localhost:8000/?at=39.5,-100.5](http://localhost:8000/?at=39.5,-100.5)
   - Any other airport in the data file: check-data.html has a **Pretend I'm here** link for each one.
6. **Check your data** any time at [http://localhost:8000/check-data.html](http://localhost:8000/check-data.html).
7. **Stop the server** by clicking in the terminal and pressing `Ctrl` + `C`.

Tip: to see the phone layout on a computer, open the browser's developer tools (`F12`) and turn on the device toolbar (`Ctrl` + `Shift` + `M` in Chrome or Edge).

> Phones only share their location with websites that use **https://**, so test on a real phone after publishing (below).

---

## Publish it for free

Both options below give you an **https://** address, which phones need before they will share their location.

### Option A: GitHub Pages (recommended)

You can do all of this in the browser, with no extra software. Allow about 15 minutes the first time.

1. **Create a free account** at [github.com/signup](https://github.com/signup). Your username becomes part of the app's web address.
   - **Privacy tip:** before uploading anything, open **Settings** → **Emails** and make sure **Keep my email addresses private** is ticked. Otherwise the email address you signed up with is saved, publicly, with every change you make.
2. **Create a repository** (GitHub's word for a project folder): click **+** (top right) → **New repository**. Name it `pet-relief-finder`, choose **Public** (free GitHub Pages sites must be public), leave the other options as they are, and click **Create repository**.
3. **Upload the files:**
   1. On the new repository's page, click the **uploading an existing file** link.
   2. Open your `Pet Relief Area` folder in File Explorer and select everything inside it except the `.claude` folder, which only configures a test server. The quick way: press `Ctrl` + `A`, then hold `Ctrl` and click `.claude` to leave it out. The small `.nojekyll` file should stay selected.
   3. **Drag** the selection onto the GitHub page. (The **choose your files** link can't add folders.)
   4. When the files have finished uploading, click **Commit changes**.
   5. **Check:** the repository's main page should list `index.html` and the `css`, `data`, `icons`, `js` and `tools` folders directly. If it shows a single `Pet Relief Area` folder instead, the folder itself was dragged in. Delete the repository (**Settings** → **General** → bottom of the page → **Delete this repository**) and repeat steps 2 and 3.
4. **Turn on Pages:** click **Settings** (along the top of the repository), then **Pages** (left side). Under **Build and deployment**, set **Source** to **Deploy from a branch**, set **Branch** to **main** with folder **/ (root)**, and click **Save**.
5. **Wait a minute or two** (the first time can take up to 10), then refresh that page. It shows **Your site is live at** `https://YOUR-USERNAME.github.io/pet-relief-finder/` and a **Visit site** button.
6. **Try it on your phone.** At an airport, tap **Find nearest relief area** and allow location. Anywhere else, add `?at=27.9772,-82.5311` to the end of the address to pretend you're at Tampa, then tap the button.
7. **Add it to the home screen:**
   - **iPhone (Safari):** tap **Share** → **Add to Home Screen**.
   - **Android (Chrome):** tap the app's **Add this app to your home screen** button, or the **⋮** menu → **Add to Home screen** / **Install app**.

**Updating the relief areas later on GitHub:**

1. In your repository, open the `data` folder → `relief-areas.json` → click the **pencil** icon (Edit).
2. Make your changes, then click **Commit changes**.
3. After a minute or two, open `https://YOUR-USERNAME.github.io/pet-relief-finder/check-data.html` and make sure it says **No problems found**.
4. Phones pick up the change the next time they open the app with a signal.

Edits made on GitHub don't change the copy on your computer, so pick one place to edit. To send a file you edited on your computer instead: open the `data` folder on GitHub, click **Add file** → **Upload files**, drag in your `relief-areas.json` and click **Commit changes**. It replaces the old one.

### Option B: Netlify Drop (drag and drop)

1. Go to [app.netlify.com/drop](https://app.netlify.com/drop).
2. Drag your whole `Pet Relief Area` folder onto the page. A few seconds later you get an `https://….netlify.app` address.
3. If you aren't signed in, Netlify only keeps the site for a short time. Sign up (free) when it asks, so the site stays online.
4. **To update:** edit the files on your computer, then drag the folder again onto the **Deploys** tab of your site in Netlify.

---

## Adding or changing relief areas

1. Open `data/relief-areas.json` in a **plain-text editor**, such as Notepad (Windows), TextEdit set to plain text (Mac) or [VS Code](https://code.visualstudio.com/). **Don't use Word.** It changes `"` into curly quotes, which break the file.
2. Copy a block from `data/relief-area-TEMPLATE.json` (or copy an existing relief area) and change the values.
3. Save the file, then open **check-data.html** and press **Check again**.

### Relief-area fields

| Field | What to write | Example |
|---|---|---|
| `name` | Short title travelers see | `"Relief area near Gate C12"` |
| `terminal` | **Required.** The `id` of one of this airport's terminals | `"C"` |
| `nearestGate` | Closest gate, or `""` if it isn't near a gate | `"C12"` |
| `beforeOrAfterSecurity` | **Required.** `"before"`, `"after"` or `"unknown"` | `"after"` |
| `indoorOrOutdoor` | `"indoor"`, `"outdoor"`, `"covered"` (sheltered but open-air) or `"unknown"` | `"indoor"` |
| `directions` | Short walking directions from a landmark | `"Facing Gate C12, turn left…"` |
| `notes` | Anything else (hours, closures). `""` if nothing | `""` |
| `latitude`, `longitude` | Exact spot of an **outdoor** area, or `null`. Adds the "Get walking directions" button | `27.97912`, `-82.53498` |
| `mapPinNote` | Optional: how exact the pin is | `"Pin is approximate"` |
| `status` | `"verified"` or `"unverified"` (see below) | `"verified"` |
| `statusNote` | How you know | `"Seen in person on 2026-11-02"` |
| `source` | Web address you got it from (`""` if you saw it yourself) | `"https://…"` |
| `lastChecked` | Date checked, as year-month-day | `"2026-12-03"` |

**Typing rules** (check-data.html points to the exact line if one is broken):

- Text goes in straight double quotes: `"like this"`.
- Put a comma between items, but **not** after the last item in a list or block.
- Numbers and `null` have no quotes: `"latitude": 27.97912`, `"latitude": null`.

**What "verified" means here:** the entry matches the airport's own website or official map (or you saw it in person), and `source` and `lastChecked` say where and when. Anything else, such as news stories, forum posts or old information, should be `"unverified"`. Travelers then see an amber "Unverified, please check with airport staff" note.

**The app never guesses.** Fields you leave blank or set to `"unknown"` show as "Not confirmed" or "Not listed". An airport with an empty list (`"reliefAreas": []`) clearly says no relief areas are listed yet and suggests asking staff.

### Adding an airport

1. Copy `airportTemplate` from `data/relief-area-TEMPLATE.json` into the `airports` list in `relief-areas.json` (mind the comma between airport blocks).
2. Set `code` (the 3-letter code, e.g. `"MCO"`) and `name`.
3. List the **terminals** in the order you'd pass them on the airport train or walkway:
   - `id`: a short code used by relief areas (`"A"`, `"MAIN"`, `"INTL"`).
   - `name`: what travelers see (`"Concourse A"`, `"Terminal 4"`).
   - `gates` (optional): e.g. `"A1-A40, A42A"`. Travelers then pick their gate from a list.
   - `beforeSecurityOnly: true` for check-in halls or baggage-claim buildings, which are all before security.
   - `secureAreaGroup`: give terminals **the same word** if travelers can move between them after security without being screened again (e.g. `"skylink"`). Leave it out if a terminal has its own separate checkpoint.
4. Add the relief areas, or leave `"reliefAreas": []` until you know them.
5. Open check-data.html. The airport appears in the table with links to try it in the app.

### Getting a map pin for an outdoor area

Only add one if you know the exact spot. In Google Maps on a computer, right-click the spot. The first line of the menu shows two numbers, like `33.64044, -84.41947`. Click them to copy, then put the first number in `latitude` and the second in `longitude`.

---

## How "nearest" works (and its limits)

- **Which airport:** the phone's location is compared with every airport in `data/airports.json`. If you're within 5 km (about 3 miles) of one and the phone's location is reasonably precise, the app treats you as being there. Otherwise it shows the closest three to choose from. Both numbers are in `SETTINGS` near the top of `js/app.js`.
- **Inside the airport:** GPS is unreliable indoors, so instead of guessing, the app asks one question: **not through security yet**, or **past security in terminal X** (and, optionally, which gate). Relief areas are then sorted:
  1. same side of security, in your terminal (closest gate number first);
  2. after security in a terminal you can reach without being screened again;
  3. areas where before/after security isn't confirmed;
  4. areas that would mean going through security again.
- **Gate distance is an estimate** from gate numbers (C12 is closer to C14 than to C40). It is not a walking distance.
- **The location is used once**, only when the big button is tapped, and it never leaves the phone.
- **Offline:** after the app has been opened once, it keeps a copy on the phone and still opens with no signal. When online, it always fetches the newest data first.
- **Safety net for typos:** if an edit breaks `relief-areas.json`, phones that already have the app keep showing the last copy that worked until it's fixed. check-data.html shows the mistake.

---

## Where the starting data came from

All 206 entries, for 23 airports, were checked on **2026-12-03** against each airport's own website or official interactive map, so they are marked `"verified"`. Relief areas do move, so re-check about once a year. check-data.html flags entries last checked more than a year ago.

How the entries were made:

- **Official sources only.** Each entry's `source` links the airport page or official map it came from. News stories, forums and airline pages weren't used.
- **"Not confirmed" means the airport doesn't say.** Most airports don't say whether their after-security areas are indoors or outdoors. Five entries show before/after security as "not confirmed": three in Las Vegas, where the official map doesn't make it clear, and one each in Philadelphia and LaGuardia, where the official map marks an area as before security even though it sits among the gates.
- **Conflicts are quoted, not settled.** Where an airport's website and map disagree (for example Gate F5 or F6 at MSP), the directions mention both.
- **Map pins (32)** come only from official interactive maps, and only for outdoor or curbside areas.
- **Areas only for arriving international passengers** (inside customs) are mentioned in the airport's note instead of being listed. Closed areas are left out.
- **Connected terminals** (`secureAreaGroup`) were set only where the airport says you can move between them without being screened again.

- **Tampa (TPA), 10 areas:** a covered relief area after security in each of Airsides A, C, E and F, and six outdoor areas before security outside the Main Terminal (Red and Blue sides, Baggage Claim level). Sources: TPA's *Animals in the Airport* page and its official airside and Baggage Claim maps. No map pins: the exact outdoor spots couldn't be pinned with confidence.
- **Atlanta (ATL), 9 areas:** one indoor area after security in each of Concourses T, A, B, C, D, E and F (all connected by the Plane Train), the outdoor Poochie Park at the Domestic Terminal, and an outdoor area outside door A1 at the International Terminal. Sources: ATL's amenities page, maps and relief-area article. The one map pin (door A1) was worked out from ATL's official interactive map data and may be off by a few meters. The app says so.
- **Dallas Fort Worth (DFW), 10 areas:** after-security areas near gates A29, B28, D18 and E31 (all terminals connected by Skylink; DFW lists none after security in Terminal C), outdoor areas outside lower-level doors A8, D15, D29, E2 and E38, and a temporary area in the Terminal C parking garage. Source: DFW's *Pet Travel* page. DFW doesn't say whether the after-security areas are indoors or outdoors, so the app shows "Not confirmed".
- **Denver (DEN), 15 areas:** 13 after security across Concourses A, B and C (connected by the train) and 2 before security. Source: DEN's *Traveling with Pets* page.
- **Los Angeles (LAX), 14 areas:** 10 after security (the terminals are connected after security) and 4 before. Sources: LAX's animal relief station pages and its inter-terminal connections page.
- **Chicago O'Hare (ORD), 9 areas:** 5 after security (Terminals 1 to 3 are connected; Terminal 5 is separate) and 4 before. Sources: O'Hare's terminal accessibility and airport transit pages.
- **New York JFK (JFK), 10 areas:** 6 after security and 4 at the curb, with map pins. The terminals aren't connected after security. Source: JFK's official map.
- **Orlando (MCO), 10 areas:** 7 after security and 3 before. Sources: MCO's pets and getting-around FAQs.
- **Las Vegas (LAS), 5 areas:** from the official map, including one outdoors by Terminal 3's courtesy vehicle stop. Sources: LAS's map and security page.
- **Charlotte (CLT), 7 areas:** 4 after security (all concourses are connected) and 3 before. Sources: CLT's relief area page, security page and official map.
- **Miami (MIA), 6 areas:** 4 after security and 2 outdoors before security. Source: MIA's animal relief areas page.
- **Seattle (SEA), 8 areas:** 5 after security (every checkpoint reaches every gate) and 3 outdoors before security, with map pins. Sources: SEA's traveling-with-pets page, official map and security page.
- **Newark (EWR), 7 areas:** 5 after security and 2 at the curb, with map pins. Each terminal, and each Terminal B gate area, has its own checkpoint. Source: EWR's official map.
- **Phoenix (PHX), 9 areas:** 5 after security and 4 before, including the Paw Pad and the Boneyard. Terminals 3 and 4 aren't connected after security. Sources: PHX's relief areas page, official map and connections help page.
- **Houston (IAH), 6 areas:** after security in each of Terminals A to E (connected by the Skyway) and one outdoors across from Terminal E. Sources: IAH's traveling-with-pets and connecting-passengers pages.
- **Boston (BOS), 13 areas:** 8 after security and 5 at the Arrivals curbs, with map pins. Terminals B, C and E are connected after security; A isn't. Sources: Massport's passenger services and connecting flights pages, and its official map.
- **Fort Lauderdale (FLL), 9 areas:** an indoor area in Concourses A, D, F and G and in the B/C Connector, and 4 outdoors outside the baggage claims. FLL doesn't say which concourses connect after security, so only B and C are treated as connected. Source: FLL's Assistance page.
- **Minneapolis-Saint Paul (MSP), 8 areas:** 4 after security and 4 outdoors before security. Terminals 1 and 2 have separate checkpoints. Sources: MSP's pet services and terminal information pages, and its official map.
- **New York LaGuardia (LGA), 11 areas:** 7 after security, 3 at the curb with map pins, and 1 not confirmed. Each terminal has its own checkpoint. Sources: LGA's accessibility page and official map.
- **Detroit (DTW), 4 entries:** after security next to Gate A34 (McNamara) and across from Gate D16 (Evans), outside McNamara's International Arrivals area, and one entry for the two grassy areas at either end of Evans's Departures curb. The terminals aren't connected after security. Sources: DTW's traveling-with-pets page and FAQ.
- **Philadelphia (PHL), 14 areas:** 6 after security, 7 outdoors before security with map pins, and 1 not confirmed. All terminals are connected after security. Sources: PHL's animal relief areas and checkpoint hours pages, and its official map.
- **Salt Lake City (SLC), 4 areas:** after security near Gates A9, A34 and B20 (Concourses A and B are connected by tunnels) and one outdoors by the taxi stand. Sources: SLC's animal relief stations page, its blog and its official map.
- **San Francisco (SFO), 8 areas:** 6 indoor areas after security, at the A, B, C, D, F and G gates (all terminals are linked after security), and 2 fenced outdoor areas before security at Courtyards 2 and 4 on the Arrivals level. SFO's website links the Terminal 3 spot for its D gates area, so that entry uses the Terminal 2 spot on the official map instead. No map pins: SFO's official map doesn't give coordinates. Sources: SFO's traveling-with-pets page, its official map and its June 2024 press release on Harvey Milk Terminal 1.

Every other airport in `data/airports.json` still shows "No relief areas listed" with a button to search the web.

---

## Updating the airport list (rarely needed)

`data/airports.json` comes from [OurAirports](https://ourairports.com/data/) (public domain). It holds airports with scheduled passenger flights and a 3-letter code: about 4,000 worldwide. To refresh it:

```powershell
python tools/build-airports.py
```

The icons can be redrawn the same way with `python tools/make-icons.py` (colors are at the top of that file).

---

## Privacy

- The phone's location is read only when someone taps **Find nearest relief area**, is matched to an airport on the phone, and is never sent anywhere.
- No accounts, analytics, ads or cookies. The only thing saved is the last airport viewed, kept on that phone so the home screen can offer "Back to TPA relief areas" for 12 hours.
- **Get walking directions** opens Google Maps or Apple Maps with the relief area as the destination. Those apps have their own privacy policies.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Find nearest relief area" goes straight to search | Location is blocked or the site isn't on https. Allow location for the site in the browser settings. iPhone: **Settings → Privacy & Security → Location Services → Safari Websites → While Using the App**. |
| Opening `index.html` shows "Open the app through a web server" | Use the steps in *Run it on your computer*. |
| The GitHub Pages address shows a "404" page | Wait a few more minutes. Then open the repository's **Actions** tab: "pages build and deployment" should have a green tick. Also check that `index.html` is listed directly on the repository's main page, not inside a folder. |
| The published app shows a giant blue paw print, or stays on "Loading…" | The folders didn't upload. The repository's main page should list the `css`, `data`, `icons`, `js` and `tools` folders. If any are missing, click **Add file** → **Upload files**, drag the missing folders in from File Explorer, and click **Commit changes**. |
| My data change isn't showing | Reload the app. If it still shows old information, reload once more (the app swaps in its offline copy on the next load). Then check check-data.html for typing mistakes. |
| A relief area shows "Not confirmed" | That field is missing, `"unknown"` or misspelled. check-data.html explains which. |
| `python` isn't recognized | Reinstall Python and tick "Add python.exe to PATH", or try `py -m http.server 8000`. |
| Port 8000 is already in use | Use another number: `python -m http.server 8080`, then open http://localhost:8080. |

---

## Accessibility

- Large text and tap targets (main buttons at least 56 px tall, the Find button 96 px), and zoom is always allowed.
- Text contrast of at least 7:1 in light and dark mode. "Before / after security" is shown with words and an icon as well as color.
- Works with screen readers: every screen has one main heading that receives focus, and updates such as "List updated" are read out.
- Respects the phone's "reduce motion" and dark-mode settings.
