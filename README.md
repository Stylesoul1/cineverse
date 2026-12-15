# CINEVERSE

## Deploy (free)
1. Create a GitHub account and a **public** repository named `cineverse`.
2. Upload these files (Add file > Upload files). If the `.github` folder is skipped, use Add file > Create new file, name it `.github/workflows/update-movies.yml` and paste the content.
3. Settings > Pages > Source: **GitHub Actions**.
4. Settings > Actions > General: allow actions; Workflow permissions: Read and write.
5. Actions > Update movies and deploy > **Run workflow**. Read the log.
6. Your site: `https://YOUR-USERNAME.github.io/cineverse/`

## How it works
- Runs daily around 02:17 UTC (GitHub may delay it).
- Discovery: Wikidata, releases from 150 days back to 365 days ahead. Duplicates are merged by Wikidata ID.
- Free films: needs a Wikidata public-domain statement, US origin, release before the 95-year cutoff and an Internet Archive MP4.
  These are automated checks, not legal advice. Restored versions or new music can carry separate rights, and other countries' rules differ.

## Manage (edit sources.json on GitHub)
- Turn sources or categories off with `false`.
- `blocklist`: IDs to remove, e.g. `["Q123"]`.
- `manualApproved`: films you checked yourself:
  `{"id":"my-1","title":"...","year":1920,"ia":"archive-item-id","license":"Public domain","notes":"How I checked"}`

## Limits
- Coverage depends on Wikidata volunteers; Pakistani and very new films can be missing or incomplete.
- Most films have no free-licensed poster, so a title card is shown.
- Free tiers can change. Currently: Actions is free for public repositories; Pages has about 1 GB size and 100 GB/month soft bandwidth.
- GitHub can pause schedules after 60 days without repository activity; re-enable in the Actions tab.
