# node-batch-broken-link-checker

A Node.js command-line tool that scans a directory of HTML files for broken links and writes a JSON report. Plain Node.js 20.12+, no dependencies, no web server.

It applies the rules that [EToolbox Link Inspector](https://github.com/exadel-inc/etoolbox-link-inspector), an open-source broken-link tool for Adobe Experience Manager, describes on its [Features page](https://github.com/exadel-inc/etoolbox-link-inspector/wiki/Features):

- an internal link is valid if its target exists (here: a file under the scanned directory);
- an external link gets a HEAD request, and any status outside 200-207 is broken;
- links matching an exclude regex are not checked.

It is an independent re-implementation for static files: no code from that project, no AEM.

## Run

```
npm install
npm test
```

`npm test` runs the unit tests, then scans `sample-site/` and writes `report.json`. To scan your own files over the network:

```
node bin/check-links.js path/to/site --live --out report.json
```

## Output

For the sample site, `report.json` lists 4 pages, 27 links and 9 broken links (7 unique targets): 5 links to 4 missing internal files and 4 links to 3 external URLs. Each row gives the page, title, line, element (`a[href]`, `img[src]`, ...), resolved target and status. Pages are read in parallel; each distinct target is checked once.

External statuses in the sample run are **simulated**, read from `sample-data/simulated-external-status.json`. `--live` is only tested against a local HTTP server.

## Rough edges

- The HTML scanner is regex-based, not a full parser; it ignores `srcset`, `<base>` and CSS `url()`.
- `#fragment` targets are not checked.
- No GET fallback for servers that reject HEAD, no retries, no per-host rate limit.
- Exit code is 0 even when links are broken.

Next, with real content: run both tools over the same pages and compare this report with the inspector's CSV report.
