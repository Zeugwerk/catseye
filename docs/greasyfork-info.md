TwinCAT 3 stores every POU, DUT, GVL and interface as XML with the Structured Text inside CDATA sections. GitHub and Bitbucket show that as plain XML, which makes reviewing PLC code tedious. Cat's Eye fixes this in the browser.

## Pull requests and commits

On GitHub (both pull request views and commit pages) and Bitbucket Cloud:

- Syntax highlighting for Structured Text: keywords, types, literals, strings, comments, pragmas and calls.
- The XML disappears: `<ST><![CDATA[IF bReady THEN` reads `IF bReady THEN`; LineIds, closing tags and empty scaffolding lines are hidden.
- A separator line marks where each method, property, accessor, action and transition starts, so you can see which method a change belongs to. Accessors, actions and transitions get a header such as `GET` or `ACTION Reset`.
- Inline comments keep working. The TwinCAT button (bottom left) switches back to the original XML, dimmed.

## File views

On GitHub, Bitbucket Cloud and raw files:

- A readable view with one collapsible section per POU, method, property accessor, action and transition, and an outline to jump to a method.
- A **Readable | XML** switch back to the original view.

Handled file types: `.TcPOU`, `.TcDUT`, `.TcGVL`, `.TcIO`.

## Requirements

Diff highlighting needs a browser with the CSS Custom Highlight API: Chrome, Edge, Vivaldi and Brave 105+, Safari 17.2+, Firefox 140+.

**Chrome, Edge, Vivaldi and Brave:** your userscript manager only runs scripts once you turn on **Developer mode** on the browser's extensions page (`chrome://extensions` top right, `edge://extensions` left sidebar, `vivaldi://extensions` and `brave://extensions` top right) and, if the manager's **Details** page has it, **Allow User Scripts**. Without this, the script is installed but nothing changes on the page. To check, type `typeof CatsEye` in the browser console (F12): it prints `'object'` when Cat's Eye runs.

Source, issues and changelog: [github.com/Zeugwerk/catseye](https://github.com/Zeugwerk/catseye)
