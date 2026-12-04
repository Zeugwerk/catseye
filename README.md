<p align="center"><img src="docs/icon.svg" width="88" alt=""></p>

<h1 align="center">Cat's Eye</h1>

<p align="center">
  Readable TwinCAT 3 sources on GitHub and Bitbucket.<br>
  <a href="https://github.com/Zeugwerk/catseye/releases/latest/download/catseye.user.js"><b>Install</b></a>
  &nbsp;·&nbsp; <a href="https://greasyfork.org/scripts/608913-cat-s-eye">Greasy Fork</a>
  &nbsp;·&nbsp; a userscript by <a href="https://zeugwerk.at">Zeugwerk</a>
</p>

TwinCAT stores every POU, DUT, GVL and interface as XML with the Structured Text inside CDATA sections, so code hosts show it without highlighting and full of tags. Cat's Eye fixes that in the browser, for pull requests, commits and file views.

**A TwinCAT diff on GitHub without Cat's Eye:**

![A TwinCAT method in a GitHub diff, shown as XML with Declaration, Implementation and CDATA tags](docs/images/diff-before.png)

**The same diff with Cat's Eye:**

![The same method with Cat's Eye: the XML is gone, the method header reads METHOD AppendIdent and the Structured Text is highlighted](docs/images/diff-after.png)

## Install

1. Install a userscript manager: [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. **Chrome, Edge, Vivaldi, Brave and other Chromium browsers:** allow the manager to run scripts. Without this step it installs scripts but runs none of them, and nothing changes on the page.
   1. Open the browser's extensions page and turn on **Developer mode**:

      | Browser | Extensions page | Developer mode switch |
      | --- | --- | --- |
      | Chrome | `chrome://extensions` | top right |
      | Edge | `edge://extensions` | left sidebar, near the bottom (in a narrow window, open the sidebar with ☰ first) |
      | Vivaldi | `vivaldi://extensions` | top right |
      | Brave | `brave://extensions` | top right |

   2. Click **Details** under Tampermonkey (or Violentmonkey). If there is an **Allow User Scripts** switch, turn it on as well.

   Firefox and Safari need neither step.
3. Open **[catseye.user.js](https://github.com/Zeugwerk/catseye/releases/latest/download/catseye.user.js)**. The manager shows its install page with the script's name, version and the sites it runs on; click **Install**.
   - Or install it from **[Greasy Fork](https://greasyfork.org/scripts/608913-cat-s-eye)** with the *Install this script* button. Both are the same script; a copy installed from Greasy Fork updates from Greasy Fork, one installed from the link above updates from GitHub releases.
4. Open a pull request or commit with `.TcPOU`, `.TcDUT`, `.TcGVL` or `.TcIO` changes on GitHub or Bitbucket, or one of those files. Pages that were already open need a reload.

Each browser has its own userscript manager with its own scripts, so repeat these steps in every browser you use.

Updates arrive by themselves: the manager checks the same link (Tampermonkey once a day by default) and installs a release with a higher version. To update right away, use the manager's *Check for updates*.

Browser support: diff highlighting needs the CSS Custom Highlight API (Chrome, Edge, Vivaldi and Brave 105+, Safari 17.2+, Firefox 140+). The readable file view works without it.

### Nothing changes on the page?

1. Open the browser's developer tools (F12), go to **Console** and type `typeof CatsEye`.
   - `'undefined'`: the script is not running. Check step 2 for this browser (Developer mode, and Allow User Scripts if present), check that Cat's Eye is listed and switched on in the manager's menu, then reload the page.
   - `'object'`: the script is running. The page is probably not a TwinCAT diff or file view it knows; please [open an issue](https://github.com/Zeugwerk/catseye/issues) with the page's URL (or a description, for private repositories) and the browser.
2. Chromium browsers may hide extension icons behind the puzzle-piece button in the toolbar; pin the manager there to see at a glance whether Cat's Eye runs on a page.

## What it does

**In diffs** (GitHub commits and both pull request views, Bitbucket Cloud pull requests and commits):

- Structured Text inside the XML gets syntax highlighting: keywords, types, literals, strings, comments, pragmas and calls.
- The XML disappears (**Hide**, the default): `<Declaration><![CDATA[`, `]]></ST>`, `<Implementation>`, closing tags and `LineIds` are removed, so `<ST><![CDATA[IF bReady THEN` reads `IF bReady THEN`.
- A separator line marks where each method, property, accessor, action and transition starts. Methods and properties begin right with their declaration (`METHOD PRIVATE Clear : BOOL`); accessors, actions and transitions, which have no declaration naming them, get a header such as `GET` or `ACTION Reset`.
- Graphical implementations (SFC, CFC, FBD, LD) are XML themselves; their lines stay visible, dimmed, so chart changes can still be reviewed.
- **Dim** shows the original XML again, faded.

Colours are applied with the CSS Custom Highlight API, and Hide only changes the text inside existing lines (each line keeps its original text, so Dim restores it exactly). Bitbucket's and GitHub's own elements are never moved or removed, so inline comments, line selection and the host's own scripts keep working.

**In file views** (GitHub file view, Bitbucket source view, raw files):

![The readable view of FB_StreamBuffer.TcPOU on GitHub: an outline of methods and properties, then the function block's declaration as highlighted Structured Text](docs/images/file-view.png)

- A readable view replaces the XML: one collapsible section per POU, method, property accessor, action and transition, each with its declaration and implementation, plus an outline to jump to a method.
- Graphical implementations (SFC, CFC, FBD, LD) are listed and shown as XML on request.
- **Readable | XML** switches back to the original view, which also gets the Structured Text highlighting. Clicking a line number in the readable view opens that line in the XML view.

## Settings

<img src="docs/images/settings.png" width="420" alt="The Cat's Eye settings popup: Highlight Structured Text, and XML scaffolding Dim or Hide">

- **TwinCAT button** (bottom left, on pages with TwinCAT diffs): turn highlighting off, or switch the XML between *Dim* and *Hide*.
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

The tests in `test/` cover the Structured Text tokenizer, the XML/CDATA line classifier (including diff hunks that start inside a CDATA section), the XML removal of Hide mode and the TwinCAT object parser, using `test/fixtures/FB_Sample.TcPOU`.

In the browser, `window.CatsEye` exposes the core, the settings and `refresh()` for debugging; setting `CatsEye.debug.anyFile = true` and calling `refresh()` applies the diff handling to every file on the page.

To try local changes without reinstalling, disable the released script and create a Tampermonkey script that holds only the header block plus a `@require` of your working copy, for example `// @require file:///C:/src/catseye/catseye.user.js`, and turn on *Allow access to file URLs* in the manager's extension details. Each page reload then runs the file as it is on disk.

## Releasing

1. Raise `@version` in the header of `catseye.user.js`.
2. Commit, then tag and push: `git tag v0.3.0` and `git push origin main v0.3.0`.

The CI workflow runs the tests, checks that the tag matches `@version` and publishes `catseye.user.js` as a release asset. Installed copies pick it up at their next update check. Commit messages starting with `feat`, `fix` or `doc` describe the change for users; the release notes list them.

## License

MIT, see [LICENSE](LICENSE). Made by [Zeugwerk](https://zeugwerk.at).
