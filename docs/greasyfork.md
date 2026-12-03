# Listing Cat's Eye on Greasy Fork

Greasy Fork is the main public catalogue of userscripts. A listing there makes Cat's Eye easy to find and install; GitHub stays the source.

## Set up the listing

1. Sign in at [greasyfork.org](https://greasyfork.org/) (GitHub sign-in works).
2. Open [greasyfork.org/en/import](https://greasyfork.org/en/import) (**Import scripts**; *Publish a script* only takes pasted code and has no sync option). Enter
   `https://raw.githubusercontent.com/Zeugwerk/catseye/main/catseye.user.js`
   leave the language on *detect*, choose sync type **Automatic** (Greasy Fork checks the URL about once a day) and submit.
   - Greasy Fork syncs from files in the repository, not from release assets.
   - If the script is already published, set the same URL under the script's **Admin** tab → **Source Syncing** instead.
3. For updates right after each push, open [greasyfork.org/en/users/webhook-info](https://greasyfork.org/en/users/webhook-info). It shows a payload URL and a secret; add them under the repository's *Settings → Webhooks*, content type `application/json`, push events only. Greasy Fork matches pushes to the script by the sync URL.
4. Paste the description below into the listing's additional info under the script's **Admin** tab. The license (MIT) comes from `@license`.

Greasy Fork replaces `@updateURL` and `@downloadURL` with its own URLs, so copies installed from Greasy Fork update from Greasy Fork and copies installed from GitHub update from GitHub releases. Both follow `@version`: a userscript manager installs an update only when the version goes up, so raise `@version` for every release as described in the README.

## Listing text

**Name:** Cat's Eye

**Short description** (the `@description` line):
Readable TwinCAT 3 sources on GitHub and Bitbucket: Structured Text highlighting in diffs, XML scaffolding dimmed or hidden, and a readable view for .TcPOU, .TcDUT, .TcGVL and .TcIO files.

**Additional info:**

> TwinCAT 3 stores every POU, DUT, GVL and interface as XML with the Structured Text inside CDATA sections. GitHub and Bitbucket show that as plain XML, which makes reviewing PLC code tedious. Cat's Eye fixes this in the browser.
>
> **Pull requests and commits** (GitHub, Bitbucket Cloud)
> - Syntax highlighting for Structured Text: keywords, types, literals, strings, comments, pragmas and calls.
> - The XML disappears: `<ST><![CDATA[IF bReady THEN` reads `IF bReady THEN`; LineIds, closing tags and empty scaffolding lines are hidden.
> - Object headers read `METHOD Clear`, `PROPERTY Count`, `GET`, `SET`, with a separator above each, so you can see which method a change belongs to.
> - Inline comments keep working; the TwinCAT button switches back to the original XML (dimmed).
>
> **File views** (GitHub, Bitbucket Cloud, raw files)
> - A readable view with one collapsible section per POU, method, property accessor, action and transition, and an outline to jump to a method.
> - A Readable | XML switch back to the original view.
>
> Source, issues and changelog: https://github.com/Zeugwerk/catseye
