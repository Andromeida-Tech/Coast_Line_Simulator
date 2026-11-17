# Sample regions

GEBCO extracts bundled with the app so people can explore the planner without
downloading their own grids.

These files are served statically (Vercel) and are read in the browser only.
They are **never** uploaded to S3 and never recorded in the database — see the
`sample: true` guard in `mbesUploadSession()` in `app.js`.

## Adding or replacing a region

1. Download the region from https://www.gebco.net/data-products-gridded-bathymetry-data/
   in **NetCDF** format. Download the *elevation* grid and, optionally, the
   *TID* (source identifier) grid, which enables the measured-vs-predicted layer.
2. Drop the `.nc` file(s) in this folder, keeping GEBCO's own filenames.
3. Add or edit the matching entry in `manifest.json`:

   | field      | meaning                                                      |
   |------------|--------------------------------------------------------------|
   | `id`       | unique slug, used internally                                  |
   | `name`     | card title                                                    |
   | `subtitle` | one short line under the title                                |
   | `bounds`   | shown on the card; display only, not parsed                   |
   | `elev`     | elevation `.nc` filename in this folder (required)            |
   | `tid`      | TID `.nc` filename, or `null` if you are not shipping one     |
   | `size`     | combined download size shown on the card, e.g. `"1.9 MB"`     |

A card whose file is missing renders greyed out and says so, so a half-finished
region never produces a broken click.

Keep each file under ~5 MB; these are downloaded by every visitor who clicks the card.
