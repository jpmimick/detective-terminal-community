# Detective Terminal: Community Preview

Reopen a cold case from an investigative workstation. Read archived records, follow references, connect evidence on the board, and submit your reconstruction.

This preview includes **The Quarry Road File**, a complete text-first investigation. It is a separate, local browser edition, not the Android release. No account, cloud service, payment, or telemetry is required. The original project's development is paused. This preview makes no promise of updates or support.

## Play locally

From this directory, run:

```sh
python3 -m http.server --bind 127.0.0.1 --directory app 8000
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in a modern browser. Choose **Case Files → The Quarry Road File → Get free case & begin**. Do not open the HTML file directly: the browser needs a local origin to load modules and verify the case.

Your notes and progress remain in that browser profile under the same address and port. In **Settings**, choose **Download My Backup** to keep a portable copy. Clearing browser data will remove the local copy. Do not upload your save file with a bug report.

**Spoilers:** The client validates your conclusion locally. The case JSON includes the answer key. Play before exploring the case source.

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and suggested first contributions. Browser code is in `app/`; the sole case is in `app/downloadable-cases/`. The release candidate is a text-only visual treatment: original illustration, branding art, and opening video are not included.

## Licensing

This is a source-available, noncommercial release. The code uses
[PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0).
The Quarry Road demo uses [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
You can play free, make changes, and share noncommercial versions under those
terms. Selling or other commercial use not granted by those terms requires
a separate written agreement. Contact `jpmimick` on GitHub about licensing;
don't post private business details in a public issue. See [LICENSE](LICENSE)
and [CASE-CREDITS.md](CASE-CREDITS.md).
