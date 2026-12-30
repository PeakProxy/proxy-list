# PeakProxy public proxy list

[Browse and filter online](https://peakproxy.io/tools/free-proxy-list) · [Latest release](https://github.com/PeakProxy/proxy-list/releases/tag/current) · [Refresh history](https://github.com/PeakProxy/proxy-list/actions/workflows/refresh.yml)

Download the public HTTP and SOCKS5 endpoints shown by PeakProxy. No sign-in or API key. The scheduled job checks for changes every hour. Availability and latency can change between checks.

| Format | Current download | Raw GitHub URL |
| --- | --- | --- |
| JSON array | [JSON with locations](https://github.com/PeakProxy/proxy-list/releases/download/current/proxies.json) | [JSON](https://raw.githubusercontent.com/PeakProxy/proxy-list/main/data/proxies.json) |
| CSV with header | [CSV with locations](https://github.com/PeakProxy/proxy-list/releases/download/current/proxies.csv) | [CSV](https://raw.githubusercontent.com/PeakProxy/proxy-list/main/data/proxies.csv) |
| One `scheme://host:port` per line | [TXT](https://github.com/PeakProxy/proxy-list/releases/download/current/proxies.txt) | [TXT](https://raw.githubusercontent.com/PeakProxy/proxy-list/main/data/proxies.txt) |
| Timestamp, count and digest | [Metadata](https://github.com/PeakProxy/proxy-list/releases/download/current/metadata.json) | [Metadata](https://raw.githubusercontent.com/PeakProxy/proxy-list/main/data/metadata.json) |

Use the named release assets for current location fields. The Git history and generated source archives omit them. GitHub may cache downloads. Check `updatedAt` in UTC for the last change and the Actions log for the last successful validation.

## Run locally

Install [Node.js](https://nodejs.org/) 22.16 or later. These commands work in PowerShell, bash and zsh on Windows, Linux and macOS. You can also download the repository ZIP and open a terminal in the extracted folder.

```sh
git clone https://github.com/PeakProxy/proxy-list.git
cd proxy-list
npm test
npm start
```

Read the four files in `current/`. No packages to install or environment variables to set. To fetch the separate [HProxy public feed](https://hproxy.com/docs/free-proxy-list) locally, run `node sync.mjs --hproxy`. This writes supported HTTP and SOCKS5 records to `alternate/`. Its coverage differs. Those rows never enter the PeakProxy mirror.

## Data and validation

- The [public website feed](https://peakproxy.io/api/tools/free-proxies?limit=500) supplies up to 500 records. Each has `ip`, `port`, `protocol`, `anonymity` and `latencyMs`. Unknown latency is null or blank. Location fields describe the exit IP where known. `ZZ` is an unknown country. A missing city is null or blank.
- The SHA-256 digest covers the UTF-8 bytes of `JSON.stringify(JSON.parse(file))` for the full release JSON, without whitespace or a trailing newline. The raw metadata identifies the same snapshot.
- Validation rejects seeds, stale snapshots, partial results and unexpected sources. The publisher normalizes addresses, drops malformed rows, filters restricted addresses and removes duplicate protocol, IP and port combinations. It never connects to listed proxies.
- Fetches retry twice. If a refresh fails, inspect the last successful check, verify the website sync time and retry later. The publisher checks release file hashes even on unchanged snapshots. A separate hourly check opens one issue after two consecutive failures or 165 minutes without a successful publication and closes it on recovery. Watch repository issues for alerts.

Public endpoints are operated by third parties. Use only endpoints you have permission to use. Keep logins, cookies, keys and sensitive traffic off untrusted proxies.

## Sources

The [monosans proxy list](https://github.com/monosans/proxy-list) is filtered and reformatted under its [MIT license](UPSTREAM-LICENSE). This product includes GeoLite Data created by MaxMind, available from [MaxMind](https://www.maxmind.com/). Country codes and English city names are extracted from that data and shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Refresh local copies regularly. The [MIT license](https://github.com/PeakProxy/proxy-list/blob/main/LICENSE) covers the project code.

[Proxy checker](https://peakproxy.io/tools/proxy-checker) · [Format converter](https://peakproxy.io/tools/proxy-format-converter) · [Documentation](https://docs.peakproxy.io/) · [PeakProxy](https://peakproxy.io/)
