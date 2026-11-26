<p align="center">
  <img src="assets/brand/andromeida-logo.png" alt="Andromeida" width="360">
</p>

<h1 align="center">Coastline Survey Planner</h1>

<p align="center">
  Plan multibeam sonar surveys of the seabed on a desk, before the vehicle goes in the water.
</p>

<p align="center">
  <a href="https://coastlinesimulator.vercel.app/"><b>Open the live planner</b></a> ·
  <a href="docs/user-guide.md">User guide</a> ·
  <a href="docs/developer-guide.md">Developer guide</a> ·
  <a href="#quick-start">Quick start</a>
</p>

---

## Overview

The Coastline Survey Planner is a web application for the planning of multibeam echosounder (MBES) surveys. It shows a GEBCO depth grid of the sea as a map. You put a route or a survey zone on the map. The planner then calculates the sonar coverage, the gaps, the time and the distance of the mission.

The default vehicle is a BlueROV2. The default echosounder is the Cerulean Surveyor 240-16 (240 kHz, 16-element receive array). You can add other echosounders with their own parameters.

**The goal:** to make mission planning better, so that researchers and industry operators can find the correct set of parameters for their mission before they go to sea.

## How an MBES survey works

<p align="center">
  <img src="docs/images/mbes-survey.gif" alt="Animation: an ROV moves along a survey line. Its sonar swath sweeps the seabed and makes a point cloud, coloured from shallow to deep." width="760">
</p>

1. The vehicle (an ROV) moves along a survey line at a constant depth and speed.
2. The multibeam echosounder sends a sound pulse (a ping) to the seabed.
3. The pulse makes a fan below the vehicle. This fan is the **swath**.
4. The echosounder receives the echo on many beams across the swath. Each beam gives one depth point.
5. Many pings along the line give many points. Together, these points make a **point cloud** of the seabed.
6. The survey team makes a depth map (bathymetry) from the point cloud.

The width of the swath changes with the distance from the vehicle to the seabed. In shallow water, the swath is narrow. In deep water, the swath is wide, but the sonar range can be too short. Thus, one fixed line plan does not give full coverage in all areas. The planner shows these effects before the survey.

## Why the planner is necessary

Time at sea, vehicle time and crew time are expensive. A bad plan can cause:

- **Gaps in the data.** Lines that are too far apart leave strips of seabed with no data.
- **Wasted time.** Lines that are too near each other give too much overlap and a longer mission.
- **Lost data.** A vehicle that is too high above the seabed gets no echo. A vehicle that is too fast leaves gaps between pings.
- **Risk to the vehicle.** A route can go into water that is shallower than the vehicle depth.

The planner finds these problems on a desk. You can then change the parameters and examine the result again, before the vehicle goes in the water.

## What the planner helps you decide

You set the parameters on the left. The planner calculates the results on the right, so you can compare plans and select the best one.

| You set | The planner calculates |
|---|---|
| Echosounder: swath angle, beam width, max range, ping rate | Swath width and footprint at each point of the route |
| Vehicle depth and speed | Altitude above the seabed, distance between pings, gaps along the track |
| Survey zone and pattern (lawnmower, cross-lines, spiral, perimeter) | Survey lines, waypoints and turns |
| Line heading, line spacing and overlap | Number of lines, zone coverage (%) and track length |
| Turn rate | Turn time and total mission time |

The **Mission summary** compares the four patterns for the same zone. It shows the time, the number of lines and the coverage for each pattern.

## Who can use the planner

- **Researchers** in marine science, geology and coastal engineering, who must plan a survey with a limited vehicle time.
- **Survey companies and industry operators**, for a first estimate of the lines, the time and the cost of a job.
- **ROV pilots and survey teams**, to rehearse a mission and to check the route before a dive.
- **Students and trainees**, to learn how the vehicle depth, the speed and the overlap change the coverage.

## Where you can use the planner

- Coastal, lagoon and reef surveys. The first region is Lakshadweep (Arabian Sea atolls).
- Surveys of the continental shelf near a coast, for example the Maharashtra and Gujarat sample regions.
- Harbour and port approach surveys.
- Pre-surveys of cable and pipeline routes, with the **Route** mode and the along-route side view.
- Environmental and habitat mapping, to estimate the area that one dive can cover.
- Survey design research, for example a comparison of survey patterns for one area.

> **WARNING:** Do not use the planner for navigation or for safety-related depth decisions. GEBCO data is not a nautical chart. Use official charts and local soundings for vehicle operations.

## Main functions

- **Accounts:** sign-in with an email and a password. If you forget the password, select **Forgot password?** to send a reset request. An administrator approves it, then you set a new password.
- **Bathymetry:** sample GEBCO_2026 regions (Lakshadweep, Maharashtra coast, Gujarat coast). You can also upload your own grids (NetCDF, Esri ASCII, XYZ or CSV).
- **Data source layer:** an optional GEBCO TID grid shows which depths are measured and which are predicted.
- **Echosounder editor:** a preset for the Cerulean Surveyor 240-16, and custom models.
- **Route planning:** add waypoints on the map in **Route** mode.
- **Survey zone planning:** draw a zone in **Zone** mode. The planner then makes the survey pattern automatically.
- **Four survey patterns:** **Lawnmower**, **Lawnmower + cross-lines**, **Spiral inward** and **Perimeter only**.
- **Simulation:** the vehicle moves along the route at up to 1000 times real time.
- **Readings:** seabed depth, altitude, swath width, ping step and footprint, track length, time and swept area.
- **Views:** a cross-track side view, a profile along the route, a coast profile and a 3D view of the seabed.
- **Recent data:** the grids that you uploaded in the last 7 days, with their echosounder and vehicle settings.
- **Phone and tablet layout:** for phones, for touch tablets held upright, and for phones held sideways. It has a bottom sheet and a crosshair to put points accurately.
- **Light and dark themes.**

## How the planner works

```mermaid
flowchart TD
    A[Sign in] --> B[Setup: Survey data tab]
    B --> B1[Select a sample region]
    B --> B2[Upload your grids or<br/>select a recent upload]
    B1 --> C[Setup: Echosounder tab<br/>select or edit a model]
    B2 --> C
    C --> D{Own files that are not saved?}
    D -- Yes --> D1[Agree to the data terms]
    D -- No --> E
    D1 --> E[Open dashboard]
    E --> F[Set Depth and Speed<br/>in Survey controls]
    F --> G{Map click mode}
    G -- Route --> H[Add manual waypoints]
    G -- Zone --> I[Put zone corners and close the zone<br/>select pattern, heading, spacing, overlap]
    H --> J[Simulate or Instant]
    I --> J
    J --> K[Check readings, Mission summary,<br/>side views and 3D view]
    K -- Change the plan --> F
    K -- Change the echosounder --> C
```

## Quick start

The live planner is at <https://coastlinesimulator.vercel.app/>. You must have an account to use it. To make an account, see [Accounts](docs/user-guide.md#accounts).

1. Open <https://coastlinesimulator.vercel.app/> in a desktop browser.
2. Enter your **Email** and **Password**, then select **Sign in**.
3. On the **Survey data** tab, select the **Maharashtra coast** sample region card.
4. Select the **Next: Echosounder** arrow button.
5. Make sure that the **Cerulean Surveyor 240-16** card is selected. It is the default.
6. Select **Open dashboard**.
7. In **Survey controls**, set **Depth** and **Speed** for the vehicle.
8. Under **Map click**, select **Zone**.
9. Click four points in the sea, then click the first point again to close the zone.
10. Read the **Mission summary**. Change **Overlap (%)** or **Survey pattern** and compare the results.
11. Select **Simulate**.

For all procedures, with screenshots, see the [user guide](docs/user-guide.md).

## Documentation

| Document | For | Contents |
|---|---|---|
| [User guide](docs/user-guide.md) | Survey operators | Procedures with screenshots, sonar parameters, data, limitations, glossary |
| [Developer guide](docs/developer-guide.md) | Frontend developers and QA | Tech stack, codebase map, styling, common changes, local run, tests, deployment |
| [Backend guide](docs/backend-guide.md) | Backend developers | Django API, data model, authentication and password reset, file storage, configuration, deployment on Render |
| [Test guide](https://github.com/yusuf00hasan/Coast_Line_Simulator/blob/qa-playwright-tests/tests/README.md) | QA | How to run, watch and write the Playwright tests (on the `qa-playwright-tests` branch) |
| [Sample regions](samples/README.md) | Developers | How to add or replace a sample GEBCO region |
| [Tools](tools/README.md) | Developers | Scripts for the screenshots, video tutorials, README animation and setup background |

## Project status

The planner is in active development. The current version plans and simulates surveys on the sample regions and on your own grids.

- **Available:** route and zone planning, four survey patterns, simulation, readings, side views and 3D view, phone layout.
- **Not available yet:** export of the plan to a file or to the ground control station (GCS). [TODO: planned export format and target date.]
- **Not done yet:** a comparison of a plan with the data from a real survey. [TODO: confirm.]

## Limitations

- The depth comes from the GEBCO grid. The planner cannot show terrain smaller than one grid cell (approximately 460 m in the samples).
- The sonar model is geometric. It does not use frequency, absorption, seabed type or noise.
- The planner does not model currents, waves, tides or vehicle dynamics.
- The planner does not export the route or the survey zone, and does not save them between sessions.
- The sign-in is kept for one browser tab only. A new tab needs a new sign-in.
- At present, a password reset needs the approval of an administrator, because the server does not send email. There is no function to send a new verification email.

For the full list, see [Limitations](docs/user-guide.md#limitations) in the user guide.

## Development

The site is static HTML, CSS and JavaScript with no build step. To run it locally:

```bash
python3 -m http.server 8000      # then open http://localhost:8000/
```

Sign-in uses the production backend, so a local copy needs network access.

> [!IMPORTANT]
> **Tests are on a separate branch.** The Playwright end-to-end tests, the test guide, the screenshot script and the video script are on the [`qa-playwright-tests`](https://github.com/yusuf00hasan/Coast_Line_Simulator/tree/qa-playwright-tests) branch. They are not on `main` yet. All test cases, their IDs and their distribution are listed in the [QA test sheet](https://docs.google.com/spreadsheets/d/17xnQup7gsOsoluVhMijDmwWVlwVXzf3LLOS9eC-zY18/edit?gid=1495010412#gid=1495010412). See the [developer guide on that branch](https://github.com/yusuf00hasan/Coast_Line_Simulator/blob/qa-playwright-tests/docs/developer-guide.md#tests).

See the [developer guide](docs/developer-guide.md) for the architecture and deployment.

## License and credits

[TODO: license.]

- Bathymetry: GEBCO Compilation Group, GEBCO_2026 Grid. [TODO: exact citation and DOI.]
- Echosounder: Cerulean Sonar Surveyor 240-16.
- Vehicle: Blue Robotics BlueROV2.
