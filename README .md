# MBES Survey Planner

A local, browser-based dashboard for planning multibeam echosounder (MBES) surveys on GEBCO bathymetry. It is part of our custom GCS work, currently targeting a BlueROV2 carrying a Cerulean Surveyor 240-16 (240 kHz, 16-element receive array).








###
> Status: working draft. Items in [square brackets] still need to be filled in from the code.

## What it does

- Loads the GEBCO bathymetry files for a region you pick.
- Lets you set the sonar parameters used for planning (see [Sonar parameters](#sonar-parameters)).
- Lets you plan a survey two ways:
  - place waypoints by hand, or
  - draw a survey zone and generate a lawnmower-type pattern inside it.
- First region of interest: Lakshadweep.

## Quick start

1. Get the GEBCO files for your region. They are not bundled with this repo. [Download source and GEBCO release/version.]
2. Open `[index.html]` in a browser. No server or build step is needed. [Confirm.]
3. Pick the region's GEBCO files in the dashboard.
4. Set the sonar parameters.
5. Plan waypoints or draw a survey zone and generate the pattern.
6. [Export / save the plan. Describe format and where it goes.]

## Sonar parameters

[List each parameter the dashboard exposes, with units and defaults. Suggested table:]

| Parameter | Unit | Default | Used for |
|---|---|---|---|
| [e.g. swath angle] | [deg] | [ ] | [ ] |
| [e.g. overlap] | [%] | [ ] | [ ] |
| [e.g. altitude above seabed] | [m] | [ ] | [ ] |

## Survey patterns

- **Manual waypoints:** [how to add, move and delete points]
- **Lawnmower:** [what you set: zone polygon, line spacing or overlap, heading, turn handling]
- [Other patterns, if any]

## Data

- **Bathymetry:** GEBCO grid, [release/year, format]. Please cite as required by GEBCO: [attribution text for the release you use].
- GEBCO is a global grid at coarse resolution. It is good for planning, not for navigation or for knowing the true depth at a spot. [Add the resolution you use.]

## How it fits with the rest of the system

- **Vehicle and sonar:** BlueROV2 with a Cerulean Surveyor 240-16.
- **GCS:** the plan is meant to feed our custom GCS. [Describe how waypoints get from the planner to the GCS, for example file import or paste, and the waypoint fields used: lat, lon, depth, speed, hold time.]
- **Sonar viewer and recorder:** a separate tool, not part of this planner.

## Limitations

- [e.g. GEBCO resolution limits how well it predicts depth along a line.]
- [e.g. no vehicle dynamics or current model in the line planning.]
- [e.g. not yet tested on a real survey.]


## License and credits

[License.] Bathymetry: GEBCO. Sonar: Cerulean Sonar Surveyor 240-16.
