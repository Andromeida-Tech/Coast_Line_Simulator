# User guide

This guide is for survey operators. It tells you how to use the Coastline Survey Planner, step by step. For an overview, see the [README](../README.md).

**Contents:** [Operating procedures](#operating-procedures) · [Sonar parameters](#sonar-parameters) · [Data](#data) · [Limitations](#limitations) · [Glossary](#glossary)

## Operating procedures

### Sign in

![Sign-in screen](images/01-sign-in.png)

To make an account:

1. On the sign-in screen, select **Create one**.
2. Enter **First name**, **Last name**, **Country**, **Email** and **Password**.
3. Enter the same password in **Confirm password**. The password must have a minimum of 8 characters.
4. Select **Create account**.
5. Open the verification email and click the link in it.
6. Select **Go to sign in**.

To sign in:

1. Enter your **Email** and **Password**.
2. Select **Sign in**, or push Enter.

The planner then shows the setup screen. To sign out, select **Sign out** in the top bar.

> **CAUTION:** Do not close the browser tab during a session if you must keep your echosounder edits. The planner keeps custom echosounders and the sign-in only for the browser session.

### Select a region or load GEBCO files

![Region selection on the Survey data tab](images/02-region-select.png)

The **Survey data** tab shows the upload tile (**Upload your grids**), your recent uploads (tag **You**) and the sample regions (label **Sample region**).

To use a sample region:

1. Select the **Survey data** tab.
2. Select a sample region card, for example **Lakshadweep**.
3. Wait until the card shows that the region is loaded.

To use your own GEBCO files:

1. Download the region from GEBCO as NetCDF. Download the elevation grid and, if necessary, the TID grid.
2. Select the **+** tile (**Upload your grids**).
3. Select the elevation file. You can also select the elevation file and the TID file together.
4. Read the alert, if the planner shows one. The alert tells you if a file is incorrect or for a different area.
5. (Optional) Enter a name in **Region**.
6. (Optional) Select **Ports & towns** to show the built-in port and town labels.
7. (Optional) Select **+ places.json** to add your own place labels. The file is a list of name, lat and lon.

To use a recent upload:

1. Select a card with the tag **You**.
2. Wait until the grid downloads. The planner restores the echosounder, depth and speed that you used with that grid.

> **CAUTION:** Select only one elevation grid and one TID grid at a time. If you select two grids of the same type, the planner ignores the selection.

> **CAUTION:** Make sure that the TID grid is for the same area as the elevation grid. The planner does not use a TID grid that does not match.

To remove your own files from the selection, select the **×** on the upload tile (**Clear your files**).

### Set the sonar parameters

![Echosounder tab](images/03-sonar-setup.png)

1. Select the **Next: Echosounder** arrow button, or select the **Echosounder** tab.
2. Click an echosounder card to use that model.
3. To change the parameters, select the pencil on the card.
4. Enter the values. See [Sonar parameters](#sonar-parameters).
5. Select **Done**.
6. Select **Open dashboard**.

To add a custom model, select **+** in the echosounder list, then enter a name and the values. To return a preset to its values, select **Reset to defaults**. To remove a custom model, select **Delete**.

If you enter a value out of range, the planner changes it to the nearest limit when you leave the field. The hint under the field shows the allowed range.

> **CAUTION:** Read the **Data use & terms** dialog before you select **Agree & open dashboard**. When you open the dashboard with your own new files, the planner uploads the grids and the settings to the server.

To change the region or the echosounder later, select **Setup** in the top bar. Then select **Open dashboard** or **Back to dashboard**.

### Plan a route with manual waypoints

![Route with manual waypoints](images/05-manual-waypoints.png)

1. Open **Survey controls** from the tool rail on the left.
2. Set **Depth** (vehicle depth below the surface) and **Speed**.
3. Under **Map click**, select **Route**.
4. Click a point in the sea to add the first waypoint.
5. Click more points to add more waypoints. The route needs a minimum of two waypoints.
6. To remove the last waypoint, select **Undo the last point**.
7. To remove the full route and the survey zone, select **Clear the route and the survey zone**.

To see the list of waypoints, open **Mission planner** and open the **Waypoints** section. Each row shows the position, the seabed depth and the leg length.

The planner does not let you put a waypoint on land. You cannot move one waypoint or delete a waypoint in the middle of the route. To change the route, use **Undo** and add the points again.

> **CAUTION:** Do not select **Route** when a survey zone is closed if you must keep the zone. A click in **Route** mode clears the zone and starts a new route.

To pan the map, drag it. To zoom, use the mouse wheel or the **Zoom in** and **Zoom out** buttons. **Fit the grid** shows the full region.

### Plan a survey zone with a lawnmower pattern

![Survey zone with a lawnmower pattern](images/06-survey-zone.png)

1. Under **Map click**, select **Zone**.
2. Open **Mission planner** from the tool rail.
3. Click the map to put the corners of the zone. Put a minimum of three corners.
4. Click the first corner, or select **Close zone**.
5. In **Survey pattern**, select **Lawnmower**.
6. In **Line heading**, select **Fewest lines**, **Along depth contours** or **Manual**.
7. If you select **Manual**, enter the **Bearing (°)**.
8. In **Line spacing from**, select **Median swath**, **Narrow swath (P10)** or **Manual spacing**.
9. If you select **Manual spacing**, enter the **Spacing (m)**.
10. Set **Overlap (%)** and **Turn rate (°/s)**.
11. Read the **Mission summary** card.

To change the shape of the zone, drag a corner. To remove the zone, select **Clear zone**. To remove the last corner, select **Undo**.

The planner makes the pattern again after each change. The zone must have an area of 2,000 m² or more. Lines stop at land and at water shallower than the vehicle depth plus 2 m. The vehicle then goes around these areas.

**Line spacing** with **Median swath** or **Narrow swath (P10)** is the swath width multiplied by (1 − overlap). **Narrow swath (P10)** uses the swath width that 90% of the zone exceeds, so it gives fewer gaps in shallow areas.

For a pattern with cross-lines, select **Lawnmower + cross-lines** and set **Cross-line (×)**. This value is the cross-line spacing as a multiple of the main line spacing.

To compare the patterns, open **Compare patterns** in the **Mission summary**. Click a pattern to use it.

### Simulate the survey

![Simulation in progress](images/07-simulation.png)

1. Make a route or close a survey zone.
2. In **Survey controls**, set **Playback** (simulation speed as a multiple of real time).
3. Select **Simulate**.
4. Monitor the progress bar on the top edge of the map and the progress chip.
5. To stop the simulation, select **Stop** (the same button) or the stop button on the chip.
6. To go to the end immediately, select **Finish now** on the chip.

To see the full result with no animation, select **Run the whole route instantly**. The 3D view follows the vehicle during the simulation if it is open.

You cannot add or change waypoints while the simulation runs. A change to **Depth**, **Speed** or the echosounder stops the simulation.

### Read the data panels

![Readings and panels](images/08-readings.png)

The bar under the map shows these values for the cursor, the vehicle or the selected spot (**Readout at**):

| Value | Meaning |
|---|---|
| **Seabed depth** | Depth of the seabed from the grid, in m. |
| **Altitude** | Seabed depth minus vehicle depth, in m. Red text means the vehicle is below the seabed. Amber text means out of range. |
| **Swath width** | Total width of seabed in the swath, in m. |
| **Step / footprint** | Ping distance along the track / along-track footprint, in m. Amber text means gaps between pings. |
| **Track length** | Length of the route. |
| **Time at speed** | Track length divided by **Speed**. |
| **Swept area** | Seabed area in the swath, for the plan or for the simulated part. |
| **Track with data** | Percentage of the route where the sonar gets seabed data. |

Other panels:

- **Readout** (tool rail): depth, position, data source (TID) and distance to the nearest coast.
- **Coast profile** (tool rail): a side view from the nearest coast to the cursor.
- **Side views** (tool rail): the cross-track view at one point, and the profile along the route. Click or drag the profile to examine a point.
- **3D patch view** (map buttons): a 3D view of the seabed. Select **Follow** or **Whole route**.
- **Region data & notes** (map buttons): tables of the region and the GEBCO data sources.

Map layers (top right of the map):

- **Depth**: colours for depth bands. Red tint shows water shallower than the vehicle. Amber tint shows a seabed out of sonar range.
- **Measured vs predicted**: colours for the TID source. This layer is available only when a TID grid is loaded.
- **Contours** and **Place labels**: check boxes to show or hide them.
- **Route heat**: colours the route by **Depth** or **Altitude**.

To change the theme, select the theme button in the top bar. The planner keeps the theme in this browser.

### Save or export the plan

The planner does not export the route, the waypoints or the survey zone to a file. [TODO: export format and transfer to the GCS (for example a waypoint file with lat, lon, depth, speed). The current code has no export function.]

The planner saves these items on the server when you open the dashboard with your own new files:

- The elevation grid and the TID grid.
- The echosounder name and parameters.
- The vehicle **Depth** and **Speed**.

The planner does not save sample regions. The saved grids show as **You** cards on the **Survey data** tab for 7 days.

> **CAUTION:** Write down the zone corners or the waypoint positions if you must keep the plan. The planner does not save the route or the zone. A new region, **Clear**, or a page reload removes them.

### Use the planner on a phone

![Phone layout](images/09-mobile.png)

On a screen 640 px wide or less, the planner uses the phone layout. A tab bar at the bottom has these tabs: **Controls**, **Mission**, **Readout**, **Coast** and **Views**.

1. Tap a tab to open its panel in the bottom sheet.
2. Drag the top of the sheet to change its height.
3. Tap the sea to add a waypoint or a zone corner.
4. For an accurate point, tap the crosshair button (**Place points with a crosshair**).
5. Move the map until the crosshair is on the point.
6. Tap **Add point here** (or **Add corner here** in **Zone** mode).
7. Tap **Done** when you have all the points.

To zoom, use two fingers. On the **Mission** tab, use the **Planner** and **Summary** switch to see the pattern settings or the results. The **−** and **+** buttons change the number fields in steps.

## Sonar parameters

These parameters are on the **Echosounder** tab. The defaults are the Cerulean Surveyor 240-16 preset.

| Parameter | Unit | Default | Range | Effect |
|---|---|---|---|---|
| **Frequency (kHz)** | kHz | 240 | 1 – 2000 | Saved with the session. The planner does not use it in calculations. |
| **Along-track beam (°)** | ° | 4 | 0.1 – 90 | Sets the footprint along the track: 2 × altitude × tan(beam / 2). |
| **Across-track swath (°)** | ° | 80 | 5 – 170 | Sets the swath width: 2 × altitude × tan(swath / 2), limited by the max range. |
| **RX beams / elements** | – | 16 | 2 – 512 (integer) | Sets the number of beams in the cross-track side view. |
| **Max range (m)** | m | 100 | 1 – 5000 | Limits the slant range. At an altitude of max range or more, the seabed is out of range. |
| **Vehicle depth rating (m)** | m | 300 | 1 – 12000 | Sets the maximum value of **Depth** in **Survey controls**. |
| **Ping-rate cap (Hz)** | Hz | 10 | 0.1 – 200 | Upper limit of the ping rate. The planner also applies sound speed / (2 × slant range). |
| **Sound speed (m/s)** | m/s | 1500 | 1400 – 1600 | Sets the physical ping-rate limit. |

These vehicle and plan values are on the dashboard:

| Parameter | Panel | Unit | Default | Range | Effect |
|---|---|---|---|---|---|
| **Depth** | Survey controls | m | 15 | 1 – depth rating | Vehicle depth below the surface. Altitude = seabed depth − **Depth**. |
| **Speed** | Survey controls | m/s | 0.5 | 0.1 – 10 | Sets the ping step along the track and the mission time. |
| **Playback** | Survey controls | × | 200 | 1 – 1000 | Simulation speed as a multiple of real time. Display only. |
| **Strip** | Survey controls | × | 1 | 1 – 200 | Makes the swath strips wider on the map. Display only. The values do not change. |
| **Bearing (°)** | Mission planner | ° | 0 | 0 – 179 | Line heading when **Line heading** is **Manual**. |
| **Spacing (m)** | Mission planner | m | 30 | 2 – 2000 | Line spacing when **Line spacing from** is **Manual spacing**. |
| **Overlap (%)** | Mission planner | % | 20 | 0 – 80 | Share of each swath that overlaps the next swath. |
| **Turn rate (°/s)** | Mission planner | °/s | 15 | 1 – 180 | Vehicle turn rate. Sets the turn time. |
| **Cross-line (×)** | Mission planner | × | 5 | 1.5 – 50 | Cross-line spacing as a multiple of the main line spacing. |
| **Span km** | 3D patch view | km | 3 | 0.2 – 200 | Width of the 3D window when it follows the vehicle. |
| **Vert ×** | 3D patch view | × | auto | 1 – 500 | Vertical exaggeration of the 3D view. |

The planner shows these conditions at each point:

- **Below seabed**: altitude is 0.3 m or less. The sonar gets no data.
- **Out of range**: altitude is equal to or more than **Max range (m)**. The sonar gets no data.
- **Along-track gaps**: the ping step is more than the footprint. Decrease the speed or increase the altitude.

## Data

**Bathymetry release:** GEBCO_2026 Grid, from <https://www.gebco.net>. The sample grids have a cell size of 15 arc-seconds (approximately 460 m in latitude).

**Sample regions** (in `samples/`, listed in `samples/manifest.json`):

| Region | Area | Bounds | Grids | Size |
|---|---|---|---|---|
| Lakshadweep | Arabian Sea atolls | 7.9–12.0°N · 71.6–74.2°E | Elevation + TID | 1.9 MB |
| Maharashtra coast | Mumbai to Goa shelf | 15.5–20.5°N · 71.0–74.5°E | Elevation + TID | 3.1 MB |
| Gujarat coast | Kachchh and Khambhat, with offshore shelf | 19.5–24.5°N · 65.5–74.0°E | Elevation + TID | 7.4 MB |

**Supported file formats:**

| Format | Extensions | Notes |
|---|---|---|
| NetCDF (classic or NetCDF-4/HDF5) | `.nc`, `.nc4`, `.cdf` | Recommended. Needs a 2D [lat, lon] variable named `elevation`, `z`, `bathymetry`, `depth` or `Band1`, or `tid` for a TID grid. |
| Esri ASCII grid | `.asc` | Text grid. Maximum 40 MB. |
| XYZ text | `.xyz`, `.csv`, `.txt` | Columns lon, lat, value. Maximum 40 MB. |

The maximum grid size is 40 million cells (approximately 4000 × 4000). Elevation is positive above sea level and negative below sea level, as in GEBCO.

**TID layer:** the GEBCO Type Identifier (TID) grid tells the source of each cell. The planner shows it in the **Measured vs predicted** layer, in the **Readout** card and in **Region data & notes**:

- Measured: single-beam, multibeam, seismic, isolated soundings, ENC chart soundings, lidar, satellite optical depth, combined direct measurements (TID 10–17).
- Mixed: digitised chart contours, multiple sources (TID 42, 44).
- Predicted: satellite gravity, interpolation, other pre-made grids (TID 40, 41, 43).

**Attribution:** use the GEBCO citation for the release. For GEBCO_2026: [TODO: exact GEBCO_2026 citation text and DOI from gebco.net, for example "GEBCO Compilation Group (2026) GEBCO 2026 Grid (doi:...)"].

> **WARNING:** Do not use GEBCO data or this planner for navigation or for safety-related decisions. GEBCO states that the grid is not for navigation. Depths under approximately 20 m are often satellite estimates and can be incorrect. For dives, anchoring and vehicle operations, use official nautical charts and local soundings.

## Limitations

- The depth comes from the GEBCO grid (15 arc-seconds in the samples). The planner cannot show terrain smaller than one grid cell.
- The planner interpolates the depth between grid cells. Depths in shallow water are often predicted, not measured.
- The sonar model is geometric. It uses the swath angle, the max range and the ping rate. It does not use frequency, source level, absorption, seabed type or noise.
- The planner does not model water currents, waves, tides or vehicle dynamics. The vehicle moves in straight lines at a constant speed and depth.
- Turn time is the total heading change divided by the turn rate. The planner does not model the turn radius.
- The vehicle depth is constant for the full route. The planner does not follow the terrain.
- The planner does not export the route or the zone, and does not save them between sessions.
- You cannot move or delete a single waypoint in the middle of a route.
- Text grids (`.asc`, `.xyz`, `.csv`) have a limit of 40 MB. Grids have a limit of 40 million cells.
- The planner needs a connection to the server for sign-in and for recent uploads.
- [TODO: Confirm if the planner has been tested on a real survey.]

## Glossary

| Term | Definition |
|---|---|
| **Altitude** | The distance from the vehicle to the seabed below it. |
| **Bathymetry** | The measurement of the depth of the seabed. |
| **Cross-line** | A survey line at 90° to the main lines. It is used to check the data. |
| **Echosounder** | A sonar that measures the depth of water. |
| **Footprint** | The length of seabed in one ping, along the track. |
| **GCS** | Ground control station. The software that controls the vehicle from the surface. |
| **GEBCO** | General Bathymetric Chart of the Oceans. A global depth grid of the seabed. |
| **Lawnmower pattern** | A survey pattern of parallel lines, with turns at the ends. |
| **MBES** | Multibeam echosounder. A sonar that measures many depths across the track in one ping. |
| **NetCDF** | A file format for grid data. GEBCO supplies grids in this format. |
| **Overlap** | The part of a swath that also falls in the next swath. |
| **P10** | The 10th percentile. 90% of the values are more than this value. |
| **Ping** | One sound pulse from the sonar and its echo. |
| **Ping rate** | The number of pings in one second. |
| **Slant range** | The straight distance from the sonar to a point on the seabed. |
| **Survey zone** | The area that you put on the map for a survey pattern. |
| **Swath** | The strip of seabed that the sonar measures across the track. |
| **TID** | Type Identifier. A GEBCO grid that tells the data source of each depth cell. |
| **Waypoint** | A point with a latitude and a longitude on the route of the vehicle. |
