# Companion (experimental, optional)

Runs Amadal Creative from your own computer and, if you already have a SearXNG on the same computer, adds its web results as references.

**Start:** unzip the package, double-click `Start-Amadal.cmd`. The page opens at `http://127.0.0.1:43117/`. Python 3.9 or newer is needed; the launcher says so if it is missing. Docker is not needed.

**Web results (optional):** write the address of your SearXNG in a file named `searxng.txt` next to the launcher, for example `http://127.0.0.1:8888`. Its `settings.yml` must list `json` under `search: formats:`. SearXNG has no native Windows installer, so it needs WSL or Docker; that is why it is not included.

**Pair:** in Settings, "Companion", type the six-digit code shown in the companion's window. The session lasts up to 8 hours and is forgotten when the page reloads.

**Stop:** close the window, or press Stop in Settings.

**Uninstall:** delete the folder. Nothing was installed, no service was created and nothing starts with Windows. To forget the page's own data first, use Settings, "Reset this site".

## What it can and cannot do
- Listens on `127.0.0.1` only. Other computers cannot reach it.
- Answers only this site and its own local page (Origin and Host are both checked), and only after pairing.
- Serves the files that were in `site` when it started, by exact name. It never opens a path or an address it was sent, and never runs a command.
- Searches travel in the request body. Nothing is logged or saved.
- Web results have no confirmed licence, so they are saved as references and cannot be downloaded from here.
