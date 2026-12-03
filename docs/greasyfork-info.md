TwinCAT 3 stores every POU, DUT, GVL and interface as XML with the Structured Text inside CDATA sections. GitHub and Bitbucket show that as plain XML, which makes reviewing PLC code tedious. Cat's Eye fixes this in the browser.

## Pull requests and commits

On GitHub (both pull request views and commit pages) and Bitbucket Cloud:

- Syntax highlighting for Structured Text: keywords, types, literals, strings, comments, pragmas and calls.
- The XML disappears: `<ST><![CDATA[IF bReady THEN` reads `IF bReady THEN`; LineIds, closing tags and empty scaffolding lines are hidden.
- Object headers read `METHOD Clear`, `PROPERTY Count`, `GET`, `SET`, with a separator above each, so you can see which method a change belongs to.
- Inline comments keep working. The TwinCAT button (bottom left) switches back to the original XML, dimmed.

## File views

On GitHub, Bitbucket Cloud and raw files:

- A readable view with one collapsible section per POU, method, property accessor, action and transition, and an outline to jump to a method.
- A **Readable | XML** switch back to the original view.

Handled file types: `.TcPOU`, `.TcDUT`, `.TcGVL`, `.TcIO`.

## Requirements

Diff highlighting needs a browser with the CSS Custom Highlight API: Chrome, Edge, Vivaldi and Brave 105+, Safari 17.2+, Firefox 140+. In Chromium browsers, turn on **Allow User Scripts** (or Developer mode) for your userscript manager.

Source, issues and changelog: [github.com/Zeugwerk/catseye](https://github.com/Zeugwerk/catseye)
