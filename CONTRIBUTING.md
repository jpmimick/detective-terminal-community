# Contributing

Forks and pull requests are welcome under the noncommercial terms in [LICENSE](LICENSE). The original project is paused; an issue or pull request may not receive an immediate response. Only submit material you have the rights to share under the applicable terms. Submitting a contribution does not by itself give the project permission to sell it. Any inclusion in a separate paid edition needs additional permission.

## Good first contributions

- Report a reproducible issue in the Quarry Road demo, with browser and screen size.
- Improve keyboard navigation, contrast, or small-screen reading.
- Write an original case as data. First propose its premise without publishing the solution; include a route through all required clues and a failing/working validation example.
- Keep changes scoped. Don't add logins, analytics, new services, private game assets, or content without compatible rights.

For reports and pull requests, tell us what you expected, what happened, and how you verified it. Remove player names, save files, credentials, and private images. Label screenshots or examples that spoil a case.

## Run checks

With Python 3 you can play without installing JavaScript dependencies. For development, use Node.js 22+:

```sh
npm install
npm test
```

The tests check the pinned demo package, a complete solve including the evidence challenge, and an install/notes/reopen workflow through the real local UI with simulated browser DOM and storage. Before opening a pull request, also play a few minutes in your browser and verify that reloading keeps local notes. Tests are not proof of Android compatibility.

If you edit the demo JSON, update its SHA-256 in `app/public-case-catalog.mjs` to match the exact file bytes. Don't use checksums as proof of authorship or permission; they only verify the bytes.
