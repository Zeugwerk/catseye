# Cat's Eye

A userscript that makes TwinCAT 3 sources readable on GitHub and Bitbucket Cloud. TwinCAT stores every POU, DUT, GVL and interface as XML with the Structured Text inside CDATA sections, so code hosts show it without highlighting and full of tags. This script fixes that in the browser.

## What it does

**In diffs** (GitHub commits and pull requests, including the newer Files changed view, and Bitbucket Cloud pull requests and commits):

- Structured Text inside the XML gets syntax highlighting: keywords, types, literals, strings, comments, pragmas and calls.
- The XML disappears (**Hide**, the default): `<Declaration><![CDATA[`, `]]></ST>`, `<Implementation>`, closing tags and `LineIds` are removed, so `<ST><![CDATA[IF bReady THEN` reads `IF bReady THEN`.
- Object headers such as `<Method Name="Clear" Id="{...}">` read `METHOD Clear`, with a separator line above each method, property, accessor, action and transition.
- Graphical implementations (SFC, CFC, FBD, LD) are XML themselves; their lines stay visible, dimmed, so chart changes can still be reviewed.
- **Dim** (TwinCAT button, bottom left) shows the original XML again, faded.

Colours are applied with the CSS Custom Highlight API, and Hide only changes the text inside existing lines (each line keeps its original text, so Dim restores it exactly). Bitbucket's and GitHub's own elements are never moved or removed, so inline comments, line selection and the host's own scripts keep working.

**In file views** (GitHub file view, Bitbucket source view, raw files):

- A readable view replaces the XML: one collapsible section per POU, method, property accessor, action and transition, each with its declaration and implementation, plus an outline to jump to a method.
- Graphical implementations (SFC, CFC, FBD, LD) are listed and shown as XML on request.
- **Readable | XML** switches back to the original view, which also gets the Structured Text highlighting. Clicking a line number in the readable view opens that line in the XML view.

Handled file types: `.TcPOU`, `.TcDUT`, `.TcGVL`, `.TcIO`.

## Install

1. Install a userscript manager: [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/). Any manager that supports `@match` and `@grant none` works.
   - Chrome, Edge, Vivaldi and other Chromium browsers: open the manager's extension details and turn on **Allow User Scripts** (or **Developer mode** on the extensions page); without it, the manager cannot run scripts.
2. Open **[catseye.user.js](https://github.com/Zeugwerk/catseye/releases/latest/download/catseye.user.js)** and confirm the install in the manager.
3. Open a TwinCAT diff or file on GitHub or Bitbucket.

Updates arrive by themselves: the manager checks the same link (Tampermonkey once a day by default) and installs a release with a higher `@version`. To update right away, use the manager's *Check for updates*.

Browser support: diff highlighting needs the CSS Custom Highlight API (Chrome, Edge and Vivaldi 105+, Safari 17.2+, Firefox 140+). The readable file view works without it.

## Settings

- **TwinCAT button** (bottom left, on pages with TwinCAT diffs): turn highlighting off, or switch XML scaffolding between *Dim* and *Hide*.
- **Readable | XML** (top of a file view): the choice is remembered per site.

Settings are stored in the site's `localStorage` under `catseye`.

## Other hosts

GitHub Enterprise and other hosts that use the same page structure work after adding a match line to the script header, for example:

```js
// @match        https://github.example.com/*
```

Bitbucket Data Center (Server) and GitLab use different page structures and are not supported yet. Each host is a small adapter in the script (`lineAdapters` for diffs, `viewAdapters` for file views), so adding one means describing where the host keeps files and code lines.

## Development

The parsing and tokenizing core runs in Node as well as in the browser:

```powershell
node --test
```

The tests in `test/` cover the Structured Text tokenizer, the XML/CDATA line classifier (including diff hunks that start inside a CDATA section) and the TwinCAT object parser, using `test/fixtures/FB_Sample.TcPOU`.

In the browser, `window.CatsEye` exposes the core, the settings and `refresh()` for debugging; setting `CatsEye.debug.anyFile = true` and calling `refresh()` applies the diff handling to every file on the page.

To try local changes without reinstalling, disable the released script and create a Tampermonkey script that holds only the header block plus a `@require` of your working copy, for example `// @require file:///C:/src/catseye/catseye.user.js`, and turn on *Allow access to file URLs* in the manager's extension details. Each page reload then runs the file as it is on disk.

## Releasing

1. Raise `@version` in the header of `catseye.user.js`.
2. Commit, then tag and push: `git tag v0.3.0` and `git push origin main v0.3.0`.

The CI workflow runs the tests, checks that the tag matches `@version` and publishes `catseye.user.js` as a release asset. Installed copies pick it up at their next update check. Commit messages starting with `feat`, `fix` or `doc` describe the change for users; the release notes list them.

## License

MIT, see [LICENSE](LICENSE).
