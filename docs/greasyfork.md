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
4. Additional info: under the script's **Admin** tab → **Source Syncing**, sync the additional info (the default one, language matching `@name`) from
   `https://raw.githubusercontent.com/Zeugwerk/catseye/main/docs/greasyfork-info.md`
   so the description stays in the repository. To edit it by hand instead, use the script's **Update** form, which has the *Additional info* field and screenshot uploads.
5. The name and short description come from `@name` and `@description`, the license (MIT) from `@license`.

Greasy Fork replaces `@updateURL` and `@downloadURL` with its own URLs, so copies installed from Greasy Fork update from Greasy Fork and copies installed from GitHub update from GitHub releases. Both follow `@version`: a userscript manager installs an update only when the version goes up, so raise `@version` for every release as described in the README.

## Icon and screenshots

Greasy Fork does not show script icons; it ignores `@icon`. The icon (`docs/icon.svg`, embedded in `@icon` as a data URI) appears in Tampermonkey and Violentmonkey. To give the listing a picture, attach screenshots of a diff with and without Cat's Eye in the **Update** form (PNG, JPEG, GIF or WebP).
