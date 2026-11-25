# User guide

This guide is for survey operators. It tells you how to use the Coastline Survey Planner, step by step. For an overview, see the [README](../README.md).

The live planner is at <https://coastlinesimulator.vercel.app/>.

## Contents

- [Video tutorials](#video-tutorials)
- [Before you start](#before-you-start)
  - [Browser and device](#browser-and-device)
  - [What you need](#what-you-need)
- [Accounts](#accounts)
  - [Create an account](#create-an-account)
  - [Verify your email address](#verify-your-email-address)
  - [Sign in](#sign-in)
  - [Sign out](#sign-out)
  - [Session rules](#session-rules)
  - [Forgotten password](#forgotten-password)
  - [Data use and terms](#data-use-and-terms)
- [The screen at a glance](#the-screen-at-a-glance)
  - [The setup screen](#the-setup-screen)
  - [The dashboard](#the-dashboard)
  - [Mouse, keyboard and touch controls](#mouse-keyboard-and-touch-controls)
- [Operating procedures](#operating-procedures)
  - [Select a region or load GEBCO files](#select-a-region-or-load-gebco-files)
  - [Set the sonar parameters](#set-the-sonar-parameters)
  - [Plan a route with manual waypoints](#plan-a-route-with-manual-waypoints)
  - [Plan a survey zone with a lawnmower pattern](#plan-a-survey-zone-with-a-lawnmower-pattern)
  - [Read the Mission summary](#read-the-mission-summary)
  - [Simulate the survey](#simulate-the-survey)
  - [Read the data panels](#read-the-data-panels)
  - [Save or export the plan](#save-or-export-the-plan)
  - [Use the planner on a phone](#use-the-planner-on-a-phone)
- [Troubleshooting](#troubleshooting)
- [Sonar parameters](#sonar-parameters)
- [Data](#data)
- [Limitations](#limitations)
- [Glossary](#glossary)

## Video tutorials

Each video is a short animation. Select the animation to open the MP4 file.

| Video | Shows | Section |
|---|---|---|
| [Create an account](videos/v1-create-account.mp4) | The **Create account** form and the **Check your inbox** screen. | [Create an account](#create-an-account) |
| [Set up a session](videos/v2-setup.mp4) | Sign-in, the **Maharashtra coast** sample, the echosounder editor and **Open dashboard**. | [Select a region or load GEBCO files](#select-a-region-or-load-gebco-files) |
| [Plan a manual route](videos/v3-manual-route.mp4) | **Route** mode, four waypoints, **Undo** and **Simulate**. | [Plan a route with manual waypoints](#plan-a-route-with-manual-waypoints) |
| [Plan a survey zone](videos/v4-survey-zone.mp4) | **Zone** mode, the corners, **Close zone**, **Overlap (%)**, the pattern and **Compare patterns**. | [Plan a survey zone with a lawnmower pattern](#plan-a-survey-zone-with-a-lawnmower-pattern) |
| [Readings and views](videos/v5-readings.mp4) | **Simulate**, the **Readout** panel, **Side views** and the 3D view. | [Read the data panels](#read-the-data-panels) |
| [Use a phone](videos/v6-phone.mp4) | The phone tabs, the crosshair, new points and **Simulate**. | [Use the planner on a phone](#use-the-planner-on-a-phone) |

## Before you start

### Browser and device

- Use a current desktop browser, for example Chrome, Edge, Firefox or Safari. [TODO: list of tested browsers and minimum versions.]
- The planner runs in the browser. You do not install software.
- The planner draws the map, the side views and the 3D view on 2D canvases. It does not need WebGL.
- On a wide screen, the planner uses the desktop layout. On a screen 640 px wide or less, the planner uses the [phone layout](#use-the-planner-on-a-phone). Touch tablets in portrait orientation (up to 1100 px wide) and phones in landscape orientation also use the phone layout.
- The planner needs an internet connection for sign-in, for the data terms, for uploads and for your recent uploads.
- NetCDF-4 (HDF5) files also need an internet connection. The planner downloads a file reader (h5wasm) for these files when you select one.

### What you need

- An account. See [Create an account](#create-an-account).
- An email address that you can open. The planner sends a verification link to it.
- (Optional) GEBCO grid files for your survey area: an elevation grid and, if necessary, a TID grid. See [Data](#data). Without your own files, you can use the three sample regions.
- (Optional) A `places.json` file with your own place labels. See [Select a region or load GEBCO files](#select-a-region-or-load-gebco-files).

## Accounts

### Create an account

<p align="center"><a href="videos/v1-create-account.mp4"><img src="videos/v1-create-account.gif" alt="Video: the Create account form is filled in and the Check your inbox screen opens" width="640"></a><br><sub>▶ Video: Create an account. Select the animation to open the MP4.</sub></p>

<p align="center"><img src="images/10-create-account.png" alt="Create account screen with name, organization, country, phone, email and password fields" width="640"></p>

1. Open <https://coastlinesimulator.vercel.app/>.
2. On the sign-in screen, select **Create one**.
3. Enter your **First name** and your **Last name**.
4. (Optional) Enter your **Organization**.
5. Enter your **Country**.
6. (Optional) Enter your **Phone** number.
7. Enter your **Email**.
8. Enter a **Password**. The field shows the hint "At least 8 characters".
9. Enter the same password in **Confirm password**.
10. To see the password text, select the eye button (**Show password**) in the field.
11. Select **Create account**, or push Enter in the **Email**, **Password** or **Confirm password** field.

The button shows "Please wait…" while the server makes the account.

The planner examines the form before it sends it:

- If a necessary field is empty, the planner shows "First name, last name, country, email and password are required."
- If the two passwords are not the same, the planner shows "Passwords do not match."

The server examines the email and the password. If the server does not accept them, the planner shows the message from the server above the form, in the format `field: message`. [TODO: exact server password rules and messages, for example the minimum length and the "email already in use" text.]

When the server makes the account, the planner shows the **Check your inbox** screen. Go to [Verify your email address](#verify-your-email-address).

If email verification is off on the server, the planner shows **Account created** and the text "Your account is ready. You can sign in now." The planner also puts your email in the **Email** field of the sign-in screen. Select **Go to sign in**.

To go back to the sign-in screen without an account, select **Back to sign in**.

### Verify your email address

<p align="center"><img src="images/11-check-inbox.png" alt="Check your inbox screen with the email address and the Go to sign in button" width="640"></p>

The **Check your inbox** screen shows the text "We sent a verification link to", and your email address.

1. Open the verification email from the planner.
2. Click the link in the email. The link opens the planner in a new browser tab.
3. Wait while the planner shows "Verifying your email…".
4. Make sure that the planner shows "Email verified! Signing you in…".

The planner then signs you in automatically in that tab and shows the setup screen. You do not enter your password again in that tab.

In the first tab, the **Check your inbox** screen stays open. To use that tab, select **Go to sign in** and [sign in](#sign-in).

If the link is not correct or is expired, the planner shows the message from the server. It also shows "Return to sign-in and request a new link." If the planner cannot connect to the server, it shows "Network error. Try again."

The planner has no button to send a new verification link. [TODO: procedure to get a new verification link, the link expiry time, and the result of a second use of the same link.]

### Sign in

<p align="center"><img src="images/01-sign-in.png" alt="Sign-in screen with the Email and Password fields" width="640"></p>

1. Open <https://coastlinesimulator.vercel.app/>.
2. Enter your **Email**.
3. Enter your **Password**. To see the password text, select the eye button (**Show password**).
4. Select **Sign in**, or push Enter in the **Email** or **Password** field.

The button shows "Please wait…" while the server examines your account. The planner then shows the setup screen. Your email shows in the top bar.

If a field is empty, the planner shows "Enter your email and password."

If the server refuses the sign-in, the planner shows the message from the server above the form. The server refuses an incorrect email or password. The server also refuses an account with an email that is not verified. [TODO: exact server texts for an incorrect password and for an email that is not verified.]

If the planner cannot connect to the server, the **Sign in** button stays at "Please wait…". See [Troubleshooting](#troubleshooting).

### Sign out

1. Select **Sign out** in the top bar. On a phone, select the **⋯** button (**More: theme, setup, sign out**) first.

The planner tells the server to end the session. It then removes the session from the browser tab and shows the sign-in screen. The planner also removes the recent uploads that it downloaded in this tab.

### Session rules

- The planner keeps the sign-in for one browser tab only. A new tab or a new window shows the sign-in screen.
- The planner keeps the access token in memory. It keeps a refresh token in the session storage of the tab.
- When the access token expires, the planner gets a new token from the server automatically. If the server refuses the refresh token, the planner shows the sign-in screen. [TODO: access token and refresh token lifetimes.]
- When you reload the page, the planner uses the refresh token. You stay signed in, and the planner shows the setup screen.
- A page reload removes the loaded region, the route and the survey zone. Your custom echosounders and your edits to the preset stay until you close the tab.
- When you close the tab, the session and the custom echosounders are deleted. The next visit shows the sign-in screen.
- The theme (light or dark) stays in the browser for all tabs and sessions.

> **CAUTION:** Do not close the browser tab during a session if you must keep your echosounder edits. The planner keeps custom echosounders only for the browser tab session.

### Forgotten password

The planner has no function to reset a password. The sign-in screen has no **Forgot password** link. [TODO: password reset procedure, for example a contact address for the administrator.]

### Data use and terms

<p align="center"><img src="images/13-data-terms.png" alt="Data use and terms dialog with the agreement check box and the Agree and open dashboard button" width="640"></p>

The **Data use & terms** dialog shows before the dashboard opens, but only when the planner will upload your own new files. The dialog does not show for these selections:

- A sample region. The planner never uploads sample regions.
- A recent upload (a card with the tag **You**). The server already has these files.
- The same files again, after you change only the echosounder or the places. The planner uploads the files one time only.

The dialog shows each time that you open the dashboard with new files. Each session with new files makes a new copy on the server.

Summary of the terms:

- **What we store:** the grid files (elevation and, if supplied, TID) and the survey parameters (echosounder settings, region name and vehicle limits). The server also stores your account email and the time of upload.
- **Why we store it:** to make the bathymetry data quality better, to validate the coverage model and to develop the planning tools. The data can be used in aggregate for research and product improvement.
- **Where it is stored:** in object storage, through an encrypted connection, linked to your account. The data is not published, sold or shared, except with the infrastructure providers of the service.
- **Your choices:** you can ask for a copy of your data, or for its deletion. [TODO: contact address for data requests.] You must accept the terms to open the dashboard.

The bottom of the dialog shows the terms version, for example **Terms version 1.0**.

With the files, the planner also sends the echosounder name and the vehicle **Depth** and **Speed**. It also sends the time that you opened the dashboard, your time zone and the browser identification (user agent).

To accept the terms:

1. Read the text in the dialog.
2. Select the check box "I have read and agree to the terms above, and I consent to my survey data being stored and used as described."

> **CAUTION:** Do not upload grids that you must keep confidential. When you accept the terms, the planner uploads the grids and the settings to the server.

3. Select **Agree & open dashboard**.

The button shows "Saving…" while the server records your acceptance. The dashboard then opens, and the upload starts. A notice shows the upload progress, for example "Uploading elevation grid… (1/2)". At the end, the notice shows "Survey data saved ✓".

To stop, select **Cancel** or push Escape. The dashboard does not open. The setup screen shows "You need to accept the data-usage terms to open the dashboard."

## The screen at a glance

### The setup screen

The setup screen shows after sign-in. It has two tabs:

- **Survey data**: the data tiles.
  - The **+** tile (**Upload your grids**) opens a file selection. You can also drag files onto it. The tile shows the supported formats: NetCDF **.nc**, Esri ASCII **.asc** and XYZ **.xyz .csv .txt**.
  - Recent upload cards (tag **You**) show the grids that you uploaded in the last 7 days.
  - Sample region cards (tag **Sample**) show the three GEBCO sample regions.
  - An alert strip at the top shows problems with your files. Select **×** to close it.
- **Echosounder**: the echosounder cards, the **+** card (**Add your own echosounder**) and the parameter editor.

The bottom of the setup screen has these items:

- The **Next: Echosounder** arrow button. It is available when you have an elevation grid.
- **Region**: an optional name for the area. The planner fills it automatically for a sample region.
- **Ports & towns**: a check box for the built-in port and town labels. The number shows how many labels there are.
- **+ places.json**: adds your own place labels.
- **Open dashboard**: opens the map.
- **Back to dashboard**: shows only when you open the setup screen from the dashboard. It returns to the dashboard and keeps the plan.

### The dashboard

<p align="center"><img src="images/04-dashboard.png" alt="Dashboard with the top bar, the tool rail, the map, the Map layers toolbar, the legend and the stats bar" width="640"></p>

**Top bar:** the product name, the region name, your email, the theme switch (**Dark mode**), **Setup** and **Sign out**.

**Tool rail (left edge):** each icon opens a panel. A second click on the icon closes the panel. A maximum of two panels are open at a time. When you open a third panel, the planner closes the panel that was open for the longest time.

| Icon name | Panel | Contents |
|---|---|---|
| **Survey controls** | **Survey controls** | **Depth**, **Speed**, **Playback**, **Strip**, **Map click** (**View**, **Route**, **Zone**), **Simulate**, the map buttons. |
| **Mission planner** | **Mission planner** | The survey zone settings and the **Waypoints** list. |
| **Readout** | **Reading at** | Depth, position, data source and distance to the coast at one point. |
| **Coast profile** | **Side view · coast →** | A side view from the nearest coast to the cursor. |
| **Side views** | **Side views** | The cross-track view and the profile along the route. This panel opens on the right side of the map. |

The **i** button in a panel title shows help text for that panel.

**Map buttons (in Survey controls):**

| Button | Function |
|---|---|
| **Simulate** / **Stop** | Starts or stops the simulation. |
| **Run the whole route instantly** | Shows the full result with no animation. |
| **Undo the last point** | Removes the last waypoint or the last zone corner. |
| **Clear the route and the survey zone** | Removes the full plan and sets **Map click** to **View**. |
| **Zoom in** / **Zoom out** | Zooms the map at its center. |
| **Fit the grid** | Changes between a view of the full region and a view that fills the map. After a pan or a zoom, it returns to the filled view first. |
| **Region data & notes** | Opens the tables of the region and the data sources. |
| **3D patch view** | Opens or closes the 3D view of the seabed. |

**Map layers toolbar (top right of the map):**

| Button | Function |
|---|---|
| **Depth** | Colours the sea in depth bands. |
| **Measured vs predicted** | Colours the sea by the TID data source. Available only with a TID grid. |
| **Contours** | Shows or hides the depth contours. |
| **Place labels** | Shows or hides the place names. |
| **Route heat legend** | Shows or hides the route heat part of the legend. Available when a route exists. |

**Legend (bottom of the map):** the depth bands from 0 m to more than 2000 m and the land colour. With **Measured vs predicted**, the legend shows **Measured**, **Combined**, **Predicted** and **Land**. The **Route heat** part has a **Depth** and **Altitude** switch, and a colour bar with the minimum and maximum values. Its **i** button tells what the route colours mean.

**Stats bar (under the map):** **Readout at**, **Seabed depth**, **Altitude**, **Swath width**, **Step / footprint**, **Track length**, **Time at speed**, **Swept area** and **Track with data**. See [Read the data panels](#read-the-data-panels).

**Notices:** short messages show on the map for some seconds. Warnings about the survey zone stay until you close them with **×**.

You can move the **Mission summary** card and the 3D view. Drag them by the title bar. Select **−** on the **Mission summary** to collapse it.

### Mouse, keyboard and touch controls

| Action | Mouse and keyboard | Touch |
|---|---|---|
| Pan the map | Drag the map. | Drag with one finger. |
| Zoom the map | Turn the mouse wheel, or select **Zoom in** / **Zoom out**. | Pinch with two fingers. |
| Read a spot (**View** mode) | Move the cursor over the map. Click to mark the spot with a ring. | Tap the map, or use the crosshair. |
| Add a waypoint (**Route** mode) | Click the sea. | Tap the sea, or use the crosshair. |
| Add a zone corner (**Zone** mode) | Click the map. | Tap the map, or use the crosshair. |
| Close the zone | Click the first corner, or select **Close zone**. | Tap the first corner, or select **Close zone**. |
| Change the zone shape | Drag a corner in **Zone** mode. | Drag a corner in **Zone** mode. |
| Examine a point on the route | Click or drag on the **Along route** profile in **Side views**. | Tap or drag on the profile. |
| Turn the 3D view | Drag the 3D view. | Drag the 3D view. |
| Zoom the 3D view | Turn the mouse wheel on the 3D view. | [TODO: confirm pinch zoom in the 3D view.] |
| Reset the 3D view | Double-click the 3D view. | [TODO: confirm double-tap reset.] |
| Send the sign-in or the account form | Push Enter in a field. | – |
| Close **Region data & notes** | Push Escape, select **Close**, or click outside the dialog. | Tap **Close** or tap outside the dialog. |
| Close the echosounder editor | Push Escape, or select **Done** or **×**. | Tap **Done** or **×**. |
| Cancel the **Data use & terms** dialog | Push Escape, or select **Cancel**. | Tap **Cancel**. |
| Select an echosounder card | Push Enter or Space on the card. | Tap the card. |
| Stop the crosshair, close the phone menus or a full-screen view | Push Escape. | Tap **Done** or **✕**. |
| Change the height of the bottom sheet (phone) | Push the Up arrow or the Down arrow on the sheet handle. | Drag the sheet handle. |

The planner has no other keyboard shortcuts.

## Operating procedures

### Select a region or load GEBCO files

<p align="center"><a href="videos/v2-setup.mp4"><img src="videos/v2-setup.gif" alt="Video: sign-in, the Maharashtra coast sample is selected, the echosounder is edited and the dashboard opens" width="640"></a><br><sub>▶ Video: Set up a session. Select the animation to open the MP4.</sub></p>

<p align="center"><img src="images/02-region-select.png" alt="Region selection on the Survey data tab" width="640"></p>

The **Survey data** tab shows the upload tile (**Upload your grids**), your recent uploads (tag **You**) and the sample regions (label **Sample region**).

To use a sample region:

1. Select the **Survey data** tab.
2. Select a sample region card, for example **Lakshadweep**.
3. Wait until the card shows that the region is loaded.

The planner puts the region name in **Region**. Sample regions include a TID grid. If the TID file is not available, the planner shows "Loaded without the TID grid", and the elevation grid stays loaded. A sample card that is not available on the server is disabled.

To use your own GEBCO files:

1. Download the region from GEBCO as NetCDF. Download the elevation grid and, if necessary, the TID grid.
2. Select the **+** tile (**Upload your grids**), or drag the files onto the tile.
3. Select the elevation file. You can also select the elevation file and the TID file together.
4. Read the alert, if the planner shows one. The alert tells you if a file is incorrect or for a different area.
5. (Optional) Enter a name in **Region**.
6. (Optional) Select **Ports & towns** to show the built-in port and town labels.
7. (Optional) Select **+ places.json** to add your own place labels.

The planner identifies the elevation grid and the TID grid from the file contents. These rules apply:

- A new selection of an elevation grid and a TID grid replaces the old files.
- A new elevation grid for a different area removes the old TID grid. The alert tells you this.
- A new TID grid for a different area than the elevation grid is refused. The elevation grid stays.
- A TID grid without an elevation grid is not sufficient. The alert shows "That is a TID grid on its own. Add the elevation grid too — the planner cannot open without it."
- Your own files replace a sample region or a recent upload. The planner does not mix them.
- If almost all values in a grid are positive, the alert tells you that the file can contain depth (positive down) and not elevation. Then the map is inverted.

> **CAUTION:** Select only one elevation grid and one TID grid at a time. If you select two grids of the same type, the planner ignores the selection.

> **CAUTION:** Make sure that the TID grid is for the same area as the elevation grid. The planner does not use a TID grid that does not match.

To remove your own files from the selection, select the **×** on the upload tile (**Clear your files**).

**The places.json file:** a JSON list of places. Each place has a `name`, a `lat` and a `lon` in decimal degrees. You can also put the list in a `places` field. The optional field `rank` (1 major, 2 medium, 3 minor) sets the label order. The optional field `type` is `city`, `port`, `town`, `field` or `island`. The planner shows only the places in the loaded region. This example comes from `docs/examples/places.json`:

```json
{
  "places": [
    {"name": "Okha", "lat": 22.47, "lon": 69.07, "type": "port", "rank": 3},
    {"name": "Dwarka", "lat": 22.24, "lon": 68.97, "type": "town", "rank": 2},
    {"name": "Surat", "lat": 21.17, "lon": 72.83, "type": "city", "rank": 1}
  ]
}
```

When the file is correct, the chip shows "✓ N custom places". When the file is not correct JSON, the chip shows "✕ places.json". To replace the file, select the chip again.

To use a recent upload:

1. Select a card with the tag **You**.
2. Wait until the grid downloads. The card shows "Preparing…" and then "Downloading N%".
3. Read the note under the tiles. It tells which settings the planner restored, for example "Restored the settings this data was used with: echosounder …, depth 15 m, speed 0.5 m/s."

The recent upload cards show this information:

- The badge **Elevation + TID** or **Elevation only**.
- The upload age, for example "Uploaded yesterday". In the last two days, the card also shows "last day" or "2 days left".
- The region name or, if there is no name, the file name.
- When you move the cursor on the card: the file names and sizes, the grid information, the echosounder and the vehicle settings.

The planner restores the echosounder, the **Depth** and the **Speed** that you used with that grid. If no echosounder card has the same values, the planner makes a custom card with the saved name and the upload date. The planner keeps the last three downloaded sets in this tab. A second selection of these sets is immediate (the arrow tooltip shows "Downloaded: opens instantly").

### Set the sonar parameters

<p align="center"><img src="images/03-sonar-setup.png" alt="Echosounder tab" width="640"></p>

1. Select the **Next: Echosounder** arrow button, or select the **Echosounder** tab.
2. Click an echosounder card to use that model.
3. To change the parameters, select the pencil on the card.
4. Enter the values. See [Sonar parameters](#sonar-parameters).
5. Select **Done**.

> **CAUTION:** Read the **Data use & terms** dialog before you select **Agree & open dashboard**. When you open the dashboard with your own new files, the planner uploads the grids and the settings to the server. See [Data use and terms](#data-use-and-terms).

6. Select **Open dashboard**.

<p align="center"><img src="images/12-sonar-editor.png" alt="Echosounder parameter editor open beside the model card" width="640"></p>

The editor shows **Editing preset** for the preset model and **Editing custom echosounder** for a custom model. You cannot change the name of a preset. The planner applies each change immediately. A preset with changed values shows **Echosounder · edited** on its card.

To add a custom model:

1. Select the **+** card (**Add your own echosounder**). The planner copies the values of the selected model.
2. Enter a name in the name field at the top of the editor.
3. Enter the values.
4. Select **Done**.

To return a preset to its values, select **Reset to defaults**. To remove a custom model, select **Delete**. To close the editor, select **Done**, select **×** or push Escape.

When you select a field, the hint under it shows the allowed range, for example "Allowed 5 – 170 °". If you enter a value out of range, the planner changes it to the nearest limit when you leave the field. The hint then shows, for example, "Changed to 170 °, the most allowed." If the field does not contain a number, the planner keeps the last value.

To change the region or the echosounder later, select **Setup** in the top bar. Then select **Open dashboard** or **Back to dashboard**. **Back to dashboard** keeps the plan. If you changed the echosounder or the places, the planner calculates the route and the zone pattern again.

### Plan a route with manual waypoints

<p align="center"><a href="videos/v3-manual-route.mp4"><img src="videos/v3-manual-route.gif" alt="Video: Route mode, four waypoints are added, one is removed with Undo and the route is simulated" width="640"></a><br><sub>▶ Video: Plan a manual route. Select the animation to open the MP4.</sub></p>

<p align="center"><img src="images/05-manual-waypoints.png" alt="Route with manual waypoints" width="640"></p>

1. Open **Survey controls** from the tool rail on the left.
2. Set **Depth** (vehicle depth below the surface) and **Speed**.
3. Under **Map click**, select **Route**.
4. Click a point in the sea to add the first waypoint.
5. Click more points to add more waypoints. The route needs a minimum of two waypoints.
6. To remove the last waypoint, select **Undo the last point**.
7. To remove the full route and the survey zone, select **Clear the route and the survey zone**.

The route shows on the map with the swath strips. The colours of the strips show the **Route heat** value (**Depth** or **Altitude**).

To see the list of waypoints, open **Mission planner** and open the **Waypoints** section. The section opens automatically with the first waypoint. Each row shows the waypoint number (**WP1**, **WP2** …), the position, the seabed depth and the leg length from the previous waypoint. With more than 12 waypoints, the list shows the first waypoint, the number of other waypoints and the last waypoint.

The planner does not let you put a waypoint on land. It shows "That point is on land. Pick a sea point." For a point outside the grid, the planner shows "That point is outside the grid." You cannot move one waypoint or delete a waypoint in the middle of the route. To change the route, use **Undo** and add the points again.

In **View** mode, a click only reads the map. The planner shows "View only reads the map, nothing is added. To add waypoints, choose Route."

> **CAUTION:** Do not select **Route** when a survey zone is closed if you must keep the zone. A click in **Route** mode clears the zone and starts a new route. The planner shows "New route started. The survey zone was cleared."

To pan the map, drag it. To zoom, use the mouse wheel or the **Zoom in** and **Zoom out** buttons. **Fit the grid** shows the full region.

### Plan a survey zone with a lawnmower pattern

<p align="center"><a href="videos/v4-survey-zone.mp4"><img src="videos/v4-survey-zone.gif" alt="Video: Zone mode, corners are placed, the zone is closed, the overlap and the pattern are changed and the patterns are compared" width="640"></a><br><sub>▶ Video: Plan a survey zone. Select the animation to open the MP4.</sub></p>

<p align="center"><img src="images/06-survey-zone.png" alt="Survey zone with a lawnmower pattern" width="640"></p>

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

> **WARNING:** Do not use a link line that the planner draws straight across land or shallow water. The planner can show "…is drawn straight across it and is not safe: split the zone at the obstacle." Then make two zones, one on each side of the obstacle.

11. Read the **Mission summary** card. See [Read the Mission summary](#read-the-mission-summary).

The hint at the top of **Mission planner** shows the number of corners and the next step. When the zone is closed, the hint shows "Zone set."

To change the shape of the zone, drag a corner. To remove the zone, select **Clear zone**. To remove the last corner, select **Undo**. **Undo** on a closed zone opens the zone again.

The planner makes the pattern again after each change. The zone must have an area of 2,000 m² or more. Lines stop at land and at water shallower than the vehicle depth plus 2 m. The vehicle then goes around these areas.

**Line heading** options:

- **Fewest lines**: the planner selects the heading that gives the smallest number of lines.
- **Along depth contours**: the lines follow the mean slope of the seabed. If the seabed is flat, the planner uses **Fewest lines** and shows a warning.
- **Manual**: the lines use the **Bearing (°)** that you enter.

**Line spacing** with **Median swath** or **Narrow swath (P10)** is the swath width multiplied by (1 − overlap). **Narrow swath (P10)** uses the swath width that 90% of the zone exceeds, so it gives fewer gaps in shallow areas.

Other patterns in **Survey pattern**:

- **Lawnmower + cross-lines**: the lawnmower lines and cross-lines at 90°. Set **Cross-line (×)**. This value is the cross-line spacing as a multiple of the main line spacing.
- **Spiral inward**: loops from the outline to the center of the zone.
- **Perimeter only**: one loop along the zone outline.

To compare the patterns, open **Compare patterns** in the **Mission summary**. Click a pattern to use it.

### Read the Mission summary

The **Mission summary** card shows when a zone is closed. The four tiles at the top show:

| Tile | Meaning |
|---|---|
| **Total time** | Survey time plus turn time, at the vehicle **Speed**. |
| **Sweeps** (**Loops** for a spiral) | The number of survey lines or loops. For cross-lines, the tile shows the main lines + the cross-lines. |
| **Area per sweep** | The mean seabed area in the swath of one line. The second line ("net new") is the area that the line adds, without the overlap. |
| **Zone coverage** | The percentage of the zone area that the swaths cover. The second line shows the track length. |

The sections under the tiles:

- **Compare patterns**: one row for each pattern, with the coverage, the number of lines, the track length and the time. "not possible for this zone" means that the pattern cannot be used.
- **Zone**: **Zone area** and **Can be surveyed** (the part of the zone where the sonar gets seabed data). Also **Land / too shallow** (the area that the vehicle goes around) and **Seabed depth** (minimum – mean – maximum). Also **Mean altitude**, **Swath width** (median and range) and **Line spacing**.
- **Pattern details** (for example **Lawnmower details**): the lines and the times of the selected pattern. The rows are **Sweeps (lines)**, **Heading**, **Survey lines** (length), **Turns and links** (length and number of corners) and **Lines cut by obstacles**. Then **Track length**, **Survey time**, **Turn time** and **Total mission time**. Then **Avg area per sweep**, **Net new per sweep** and **Coverage rate** (km²/h). Then **Zone coverage**, **Of surveyable part** and **Overlap / wasted swath**.

**Of surveyable part** is the coverage of only the part of the zone where the sonar can get data. **Overlap / wasted swath** is the part of the swept area that falls on seabed that another line already covers, or outside the zone.

The planner shows warnings as notices on the map:

| Warning | Meaning | Action |
|---|---|---|
| "The zone contains … of land or water shallower than … m (vehicle depth + 2 m)…" | Lines stop at the obstacle and the vehicle goes around it. The times include the detours. | No action is necessary. To decrease the detours, move the zone. |
| "Over half of the zone is land, shallower than the vehicle depth, or beyond sonar range. Check the Depth setting." | The sonar gets no data in most of the zone. | Change **Depth**, or move the zone. |
| "Gaps remain where the seabed is shallow and the swath narrows…" | The swaths do not meet in shallow areas. | Select **Narrow swath (P10)**, or decrease **Overlap (%)**. |
| "The seabed is flat here, so the heading was chosen for the fewest lines." | **Along depth contours** has no slope to follow. | No action is necessary. |
| "Part of this zone can only be reached by crossing land or water shallower than…" | A link between lines crosses an obstacle. | Split the zone at the obstacle. |

The card shows an error instead of the tiles in these conditions:

- "The zone is too small (under 2,000 m²)." Make the zone larger.
- "No part of this zone can be surveyed: it is land, shallower than the vehicle depth (… m), or beyond the sonar range." Move the zone or change **Depth**.

### Simulate the survey

<p align="center"><img src="images/07-simulation.png" alt="Simulation in progress" width="640"></p>

1. Make a route or close a survey zone.
2. In **Survey controls**, set **Playback** (simulation speed as a multiple of real time).
3. Select **Simulate**.
4. Monitor the progress bar on the top edge of the map and the progress chip.
5. To stop the simulation, select **Stop** (the same button) or the stop button on the chip.
6. To go to the end immediately, select **Finish now** on the chip.

The **Simulate** button fills during the simulation and shows the percentage. Move the cursor on the progress chip to see the distance, the mission time and **Finish now**. On a touch screen, tap the chip.

At the end, the planner shows "Simulation complete ✓" with the distance and the mission time. If you stop the simulation, the planner shows "Simulation stopped at N%. Press Simulate to start again."

To see the full result with no animation, select **Run the whole route instantly**.

When you select **Simulate** or **Run the whole route instantly**, the planner opens the 3D view. If you closed the 3D view before, it stays closed. The 3D view follows the vehicle during the simulation.

If there is no route, **Simulate** shows the reason, for example "No route yet. Choose Route and click the sea to add waypoints." or "Close the zone first…".

You cannot add or change waypoints while the simulation runs. The planner shows "Stop the simulation to edit waypoints." A change to **Depth**, **Speed** or the echosounder stops the simulation. A change to **Route** or **Zone** mode also stops it. **View** mode does not stop it.

### Read the data panels

<p align="center"><a href="videos/v5-readings.mp4"><img src="videos/v5-readings.gif" alt="Video: a simulation runs, and the Readout panel, the Side views and the 3D view are opened" width="640"></a><br><sub>▶ Video: Readings and views. Select the animation to open the MP4.</sub></p>

<p align="center"><img src="images/08-readings.png" alt="Readings and panels" width="640"></p>

The bar under the map shows these values for the cursor, the vehicle or the selected spot (**Readout at**):

| Value | Meaning |
|---|---|
| **Seabed depth** | Depth of the seabed from the grid, in m. |
| **Altitude** | Seabed depth minus vehicle depth, in m. Red text ("below seabed") means the vehicle is below the seabed. Amber text means out of range. |
| **Swath width** | Total width of seabed in the swath, in m. "out of range" means that the seabed is too far below the vehicle. |
| **Step / footprint** | Ping distance along the track / along-track footprint, in m. Amber text means gaps between pings. |
| **Track length** | Length of the route. |
| **Time at speed** | Track length divided by **Speed**. |
| **Swept area** | Seabed area in the swath, for the plan or for the simulated part. |
| **Track with data** | Percentage of the route where the sonar gets seabed data. |

Other panels:

- **Readout** (tool rail): the depth ("m deep", or "m above sea level" on land) and the position. It also shows the data source (TID) and the distance to the nearest coast. Outside the grid, it shows "Outside the loaded map" and "No data here".
- **Coast profile** (tool rail): a side view from the nearest coast to the cursor. On the map, a yellow line connects the nearest coast and the cursor.
- **Side views** (tool rail): the cross-track view (the beam fan) at one point, and the profile along the route. Click or drag the profile to examine a point. On the profile, red shows the vehicle below the seabed and amber shows out of range.
- **3D patch view** (map buttons): a 3D view of the seabed. Select **Follow** or **Whole route**. **Span km** sets the width of the window in **Follow**. **Vert ×** sets the vertical exaggeration (empty is automatic). Select **⤢** to make the 3D panel fill the map area. Select **✕** to close it.
- **Region data & notes** (map buttons): tables of the region and the GEBCO data sources. The tables are "How far offshore each depth is", "Depth at a fixed distance from shore", "How much of it is measured" and "Source codes in this region". The last parts are "Where the numbers come from" and "How far to trust it". Without a TID grid, the TID tables are not available.

Map layers (top right of the map):

- **Depth**: colours for depth bands. Red tint shows water shallower than the vehicle. Amber tint shows a seabed out of sonar range.
- **Measured vs predicted**: colours for the TID source. This layer is available only when a TID grid is loaded.
- **Contours** and **Place labels**: check boxes to show or hide them.
- **Route heat**: colours the route by **Depth** or **Altitude**.

Colours on the route and the map:

| Colour | Meaning |
|---|---|
| Red on the route | The vehicle is below the seabed. The sonar gets no data. |
| Amber on the route | The seabed is out of sonar range (altitude equal to or more than **Max range (m)**). The legend help text shows the default value, 100 m. |
| Red tint on the map | The water is shallower than the vehicle depth. |
| Amber tint on the map | The seabed is beyond the sonar range at the vehicle depth. |

To change the theme, select the theme switch (**Dark mode**) in the top bar. The planner keeps the theme in this browser.

### Save or export the plan

The planner does not export the route, the waypoints or the survey zone to a file. [TODO: export format and transfer to the GCS (for example a waypoint file with lat, lon, depth, speed). The current code has no export function.]

The planner saves these items on the server when you open the dashboard with your own new files:

- The elevation grid and the TID grid.
- The echosounder name and parameters.
- The vehicle **Depth** and **Speed**.
- The region name.

The planner does not save sample regions. The saved grids show as **You** cards on the **Survey data** tab for 7 days.

If the upload fails, the planner shows "Survey upload failed:" and the reason. The planner tries the upload again the next time that you open the dashboard.

> **CAUTION:** Write down the zone corners or the waypoint positions if you must keep the plan. The planner does not save the route or the zone. A new region, **Clear**, or a page reload removes them.

### Use the planner on a phone

<p align="center"><a href="videos/v6-phone.mp4"><img src="videos/v6-phone.gif" alt="Video: the phone tabs are opened, the crosshair is used to add points and the route is simulated" width="260"></a><br><sub>▶ Video: Use a phone. Select the animation to open the MP4.</sub></p>

<p align="center"><img src="images/09-mobile.png" alt="Phone layout" width="260"></p>

On a screen 640 px wide or less, the planner uses the phone layout. A tab bar at the bottom has these tabs: **Controls**, **Mission**, **Readout**, **Coast** and **Views**.

1. Tap a tab to open its panel in the bottom sheet.
2. Drag the top of the sheet to change its height.
3. Tap the sea to add a waypoint or a zone corner.
4. For an accurate point, tap the crosshair button (**Place points with a crosshair**).
5. Move the map until the crosshair is on the point.
6. Tap **Add point here** (or **Add corner here** in **Zone** mode).
7. Tap **Done** when you have all the points.

The crosshair bar also has an undo button (**Undo the last point**). While the crosshair is on, the readings show the values at the crosshair.

Other differences in the phone layout:

- The top bar shows the region name and a **⋯** button. The **⋯** menu has the theme switch, **Setup**, **Sign out** and your email.
- Four values show in a strip under the top bar: **Seabed**, **Altitude**, **Swath** and **Track**.
- A round button opens the **Map layers** menu.
- The legend is a **Legend** chip. Tap it to open the legend.
- In **Views** and in the 3D view, the **⤢** button opens a full-screen view. Select **✕**, push Escape or use the back gesture to close it. In portrait orientation, the hint "Turn your phone sideways for wider charts" shows until you close it.

To zoom, use two fingers. On the **Mission** tab, use the **Planner** and **Summary** switch to see the pattern settings or the results. The **−** and **+** buttons change the number fields in steps.

## Troubleshooting

| Problem | Cause | Action |
|---|---|---|
| "Enter your email and password." | A sign-in field is empty. | Enter the email and the password. |
| The sign-in form shows a message from the server. | The email or the password is not correct, or the email is not verified. | Make sure that the email and the password are correct. Open the verification link in the email. |
| The **Sign in** or **Create account** button stays at "Please wait…". | The planner cannot connect to the server, or the server sent an incorrect reply. | Make sure that the internet connection operates. Reload the page and try again. [TODO: confirm server start-up delay.] |
| "First name, last name, country, email and password are required." | A necessary account field is empty. | Fill in the empty fields. |
| "Passwords do not match." | **Password** and **Confirm password** are not the same. | Enter the same password in the two fields. |
| The verification screen shows "Return to sign-in and request a new link." | The verification link is not correct, is expired or was used. | [TODO: procedure to get a new link.] |
| "Network error. Try again." on the verification screen. | The planner cannot connect to the server. | Make sure that the internet connection operates. Open the link again. |
| The sign-in screen shows in a new tab. | The session is kept for one tab only. | Sign in again in the new tab. |
| "You need to accept the data-usage terms to open the dashboard. If the dialog did not appear, check your connection and try again." | You cancelled the terms dialog, or the planner cannot connect to the server. | Select **Open dashboard** again and accept the terms. Make sure that the internet connection operates. |
| "Could not record your acceptance. Check your connection and try again." | The server did not record the acceptance. | Make sure that the internet connection operates. Select **Agree & open dashboard** again. |
| "Survey upload failed: …" | The upload of a grid did not complete. | Open the dashboard again from **Setup**. The planner tries the upload again. |
| "Add an elevation grid first — click the + tile to choose your files, or pick one of the sample regions." | No elevation grid is selected. | Select a sample region, a recent upload or your elevation file. |
| "You picked 2 elevation grids at once (…). … Nothing was changed." | Two files of the same type are in one selection. | Select one elevation grid and, if necessary, its TID grid. |
| "… is for a different area than …, so it was not used. Pick the TID grid that matches." | The TID grid does not match the elevation grid. | Select the TID grid from the same GEBCO download. |
| "That is a TID grid on its own. Add the elevation grid too — the planner cannot open without it." | Only a TID grid is selected. | Add the elevation grid. |
| "Almost every value in … is positive. If this file stores depth (positive downwards) rather than elevation, the map will come out inverted." | The file can contain depth, not elevation. | Use a GEBCO elevation grid (negative below sea level). |
| "… is N MB. Text grids are limited to 40 MB…" | An `.asc`, `.xyz`, `.csv` or `.txt` file is larger than 40 MB. | Download the area as NetCDF (`.nc`), or use a smaller area. |
| "This region has N million cells. Please pick a smaller area (up to about 4000 × 4000 cells)." | The grid has more than 40 million cells. | Download a smaller area. |
| "not a grid this planner can read (expected NetCDF, Esri ASCII, or rows of lon, lat, value)" | The file format is not supported. | Use a supported format. See [Data](#data). |
| "no 'elevation' or 'tid' variable found" or "could not find elevation/lat/lon in …" | The NetCDF file has no supported variable names. | Use a GEBCO NetCDF file, or rename the variable to `elevation`. |
| "cells are not square …" or "not a complete regular grid …" | An XYZ file is not a full regular grid. | Export the grid again with square cells and no missing rows. |
| "could not load … (internet connection needed for NetCDF4/HDF5 files)" | The NetCDF-4 reader cannot download. | Make sure that the internet connection operates, or use a classic NetCDF file. |
| "Note: The TID grid is for a different area than the elevation grid …, so it was ignored." | The TID grid size does not match the elevation grid. | Select the matching TID grid, then open the dashboard again. |
| "Loaded without the TID grid (…)." | The TID file of the sample region is not available. | Use the elevation grid only, or select the sample again later. |
| "This data could not be opened." or "… could not be downloaded (…)" | The recent upload is expired or the download failed. | Select the card again. If the card is removed, upload the files again. |
| "✕ places.json" | The places file is not correct JSON. | Correct the file. See the example in [Select a region or load GEBCO files](#select-a-region-or-load-gebco-files). |
| "That point is on land. Pick a sea point." | A waypoint is on land. | Click a point in the sea. |
| "That point is outside the grid." | The point is outside the loaded region. | Click a point inside the region. |
| "Stop the simulation to edit waypoints." | The simulation runs. | Select **Stop**, then change the route. |
| "The zone is closed. Drag a corner to reshape it, or press Clear zone." | You clicked the map after the zone was closed. | Drag a corner, or select **Clear zone**. |
| "A zone needs at least 3 corners." | **Close zone** was selected with fewer than three corners. | Add more corners. |
| "The zone is too small (under 2,000 m²)." | The zone area is too small. | Make the zone larger. |
| "No part of this zone can be surveyed: …" | The zone is land, too shallow, or out of sonar range. | Move the zone, or change **Depth**. |
| **Simulate** shows "No route yet…" or "Add at least one more waypoint…" | The route has fewer than two waypoints. | Add waypoints, or close a zone. |
| "The waypoints are all on the same spot. Add one further away." | The route has no length. | Add a waypoint at a different position. |
| **Measured vs predicted** is not available. | No TID grid is loaded. | Load the TID grid with the elevation grid. |
| The map is empty after a page reload. | A reload removes the loaded region and the plan. | Select the region again on the **Survey data** tab. |
| "Application startup failed: …" | An error stopped the planner. | Reload the page. If the error stays, tell the support team. [TODO: support contact.] |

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
| NetCDF (classic or NetCDF-4/HDF5) | `.nc`, `.nc4`, `.cdf` | Recommended. Needs a 2D [lat, lon] variable named `elevation`, `z`, `bathymetry`, `depth` or `Band1`, or `tid` for a TID grid. NetCDF-4 needs an internet connection. |
| Esri ASCII grid | `.asc` | Text grid. Maximum 40 MB. |
| XYZ text | `.xyz`, `.csv`, `.txt` | Columns lon, lat, value. Maximum 40 MB. The points must make a full regular grid with square cells. |

The maximum grid size is 40 million cells (approximately 4000 × 4000). Elevation is positive above sea level and negative below sea level, as in GEBCO. Longitude must increase from west to east.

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
- The planner needs a connection to the server for sign-in, for the data terms and for recent uploads.
- The sign-in is kept for one browser tab only. The planner has no password reset function.
- [TODO: Confirm if the planner has been tested on a real survey.]

## Glossary

| Term | Definition |
|---|---|
| **Altitude** | The distance from the vehicle to the seabed below it. |
| **Bathymetry** | The measurement of the depth of the seabed. |
| **Cross-line** | A survey line at 90° to the main lines. It is used to check the data. |
| **Crosshair** | A fixed mark at the center of the map on a touch screen. You move the map under it to put a point accurately. |
| **Echosounder** | A sonar that measures the depth of water. |
| **Elevation grid** | A grid of heights. Values are positive above sea level and negative below sea level. |
| **Footprint** | The length of seabed in one ping, along the track. |
| **GCS** | Ground control station. The software that controls the vehicle from the surface. |
| **GEBCO** | General Bathymetric Chart of the Oceans. A global depth grid of the seabed. |
| **HDF5** | A file format for large data. NetCDF-4 files use it. |
| **Lawnmower pattern** | A survey pattern of parallel lines, with turns at the ends. |
| **MBES** | Multibeam echosounder. A sonar that measures many depths across the track in one ping. |
| **NetCDF** | A file format for grid data. GEBCO supplies grids in this format. |
| **Overlap** | The part of a swath that also falls in the next swath. |
| **P10** | The 10th percentile. 90% of the values are more than this value. |
| **Ping** | One sound pulse from the sonar and its echo. |
| **Ping rate** | The number of pings in one second. |
| **Refresh token** | A code that the planner keeps in the browser tab. It gets a new access token without a new sign-in. |
| **Route heat** | The colours of the route that show the depth or the altitude at each point. |
| **Slant range** | The straight distance from the sonar to a point on the seabed. |
| **Survey zone** | The area that you put on the map for a survey pattern. |
| **Sweep** | One survey line or one loop of a pattern. |
| **Swath** | The strip of seabed that the sonar measures across the track. |
| **TID** | Type Identifier. A GEBCO grid that tells the data source of each depth cell. |
| **Waypoint** | A point with a latitude and a longitude on the route of the vehicle. |
