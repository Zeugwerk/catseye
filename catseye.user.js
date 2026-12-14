// ==UserScript==
// @name         Cat's Eye
// @namespace    catseye
// @version      0.2.4
// @description  Readable TwinCAT 3 sources on GitHub and Bitbucket: Structured Text highlighting in diffs, XML scaffolding dimmed or hidden, and a readable view for .TcPOU, .TcDUT, .TcGVL and .TcIO files.
// @author       Zeugwerk
// @license      MIT
// @icon         data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+IDxkZWZzPiA8cmFkaWFsR3JhZGllbnQgaWQ9ImlyaXMiIGN4PSI1MCUiIGN5PSI1MCUiIHI9IjU1JSI+IDxzdG9wIG9mZnNldD0iMCIgc3RvcC1jb2xvcj0iI2ZmZDg0ZCIvPiA8c3RvcCBvZmZzZXQ9IjAuNyIgc3RvcC1jb2xvcj0iI2YyYTkwMCIvPiA8c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiNiODZlMDAiLz4gPC9yYWRpYWxHcmFkaWVudD4gPC9kZWZzPiA8cmVjdCB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHJ4PSIxNCIgZmlsbD0iIzFmMmEzNyIvPiA8cGF0aCBkPSJNNSAzMkMxNiAxMyA0OCAxMyA1OSAzMkM0OCA1MSAxNiA1MSA1IDMyWiIgZmlsbD0idXJsKCNpcmlzKSIvPiA8cGF0aCBkPSJNMzIgMTRDMzcuNSAyMiAzNy41IDQyIDMyIDUwQzI2LjUgNDIgMjYuNSAyMiAzMiAxNFoiIGZpbGw9IiMxMDE2MWUiLz4gPGNpcmNsZSBjeD0iMzguNSIgY3k9IjI0LjUiIHI9IjMuMiIgZmlsbD0iI2ZmZmZmZiIgZmlsbC1vcGFjaXR5PSIwLjkiLz4gPC9zdmc+
// @homepageURL  https://github.com/Zeugwerk/catseye
// @supportURL   https://github.com/Zeugwerk/catseye/issues
// @updateURL    https://github.com/Zeugwerk/catseye/releases/latest/download/catseye.user.js
// @downloadURL  https://github.com/Zeugwerk/catseye/releases/latest/download/catseye.user.js
// @match        https://github.com/*
// @match        https://bitbucket.org/*
// @match        https://raw.githubusercontent.com/*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

/*
 * How it works
 *
 * - Diffs (GitHub commit and pull request pages, Bitbucket Cloud pull requests and commits):
 *   every visible line of a TwinCAT file is classified as Structured Text or XML scaffolding,
 *   tracking whether it sits inside a CDATA section. Colours are applied with the CSS Custom
 *   Highlight API, so the host page's DOM is never rewritten and its own scripts (inline
 *   comments, line selection, virtual scrolling) keep working. XML scaffolding is dimmed;
 *   optionally, LineIds and closing tags are hidden.
 * - File views (GitHub blob, Bitbucket source, raw files): the file is parsed and shown as a
 *   readable document, one section per POU, method, property accessor, action and transition,
 *   with a switch back to the original XML.
 */

(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Structured Text tokenizer
  // ---------------------------------------------------------------------------

  const words = (s) => new Set(s.trim().split(/\s+/));

  const ST_KEYWORDS = words(`
    PROGRAM END_PROGRAM FUNCTION_BLOCK END_FUNCTION_BLOCK FUNCTION END_FUNCTION METHOD END_METHOD
    PROPERTY END_PROPERTY INTERFACE END_INTERFACE ACTION END_ACTION TRANSITION END_TRANSITION
    TYPE END_TYPE STRUCT END_STRUCT UNION END_UNION
    VAR VAR_INPUT VAR_OUTPUT VAR_IN_OUT VAR_GLOBAL VAR_TEMP VAR_STAT VAR_INST VAR_EXTERNAL
    VAR_CONFIG VAR_ACCESS END_VAR CONSTANT RETAIN PERSISTENT NON_RETAIN
    PUBLIC PRIVATE PROTECTED INTERNAL FINAL ABSTRACT EXTENDS IMPLEMENTS
    IF THEN ELSIF ELSE END_IF CASE OF END_CASE FOR TO BY DO END_FOR WHILE END_WHILE
    REPEAT UNTIL END_REPEAT EXIT CONTINUE RETURN JMP
    AND OR XOR NOT MOD AND_THEN OR_ELSE ARRAY POINTER REFERENCE AT THIS SUPER
    __NEW __DELETE __ISVALIDREF __QUERYINTERFACE __QUERYPOINTER __TRY __CATCH __FINALLY __ENDTRY
    __VARINFO __POSITION __POUNAME
  `);

  const ST_TYPES = words(`
    BOOL BIT BYTE WORD DWORD LWORD SINT USINT INT UINT DINT UDINT LINT ULINT REAL LREAL
    STRING WSTRING TIME LTIME DATE LDATE TIME_OF_DAY LTIME_OF_DAY TOD LTOD DATE_AND_TIME
    LDATE_AND_TIME DT LDT ANY ANY_NUM ANY_INT ANY_REAL ANY_BIT ANY_STRING ANY_DATE
    ANY_ELEMENTARY ANY_DERIVED ANY_MAGNITUDE ANY_SIGNED ANY_UNSIGNED
    __UXINT __XINT __XWORD XINT UXINT XWORD PVOID HRESULT
  `);

  const ST_BUILTINS = words(`
    ADR ADRINST BITADR SIZEOF XSIZEOF INDEXOF ABS SQRT LN LOG EXP EXPT SIN COS TAN ASIN ACOS
    ATAN ATAN2 MIN MAX LIMIT SEL MUX SHL SHR ROL ROR TRUNC TRUNC_INT LEN LEFT RIGHT MID
    CONCAT INSERT DELETE REPLACE FIND MOVE LOWER_BOUND UPPER_BOUND
  `);

  const ST_LITERALS = words('TRUE FALSE');
  const DEF_KEYWORDS = words('PROGRAM FUNCTION_BLOCK FUNCTION METHOD PROPERTY INTERFACE ACTION TRANSITION TYPE');
  const MODIFIERS = words('PUBLIC PRIVATE PROTECTED INTERNAL FINAL ABSTRACT');
  const TYPE_REF_KEYWORDS = words('EXTENDS IMPLEMENTS');
  const CONVERSION_RE = /^(?:(.+)_)?TO_(.+)$/;

  const RE_NUM = /\d[\d_]*(?:#[0-9A-Fa-f_]+)?(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?/y;
  const RE_IDENT = /[A-Za-z_][A-Za-z0-9_]*/y;
  const RE_TYPED = /#[A-Za-z0-9_.:+\-#]*/y;
  const RE_ADDR = /%[IQM][XBWDL]?[0-9.*]*/y;

  function stickyLength(re, src, i) {
    re.lastIndex = i;
    const m = re.exec(src);
    return m ? m[0].length : 0;
  }

  function isConversion(up) {
    const m = CONVERSION_RE.exec(up);
    if (!m) return false;
    const ok = (t) => ST_TYPES.has(t) || t === 'BCD';
    return (!m[1] || ok(m[1])) && ok(m[2]);
  }

  function nextNonSpace(src, i, to) {
    while (i < to && (src[i] === ' ' || src[i] === '\t')) i++;
    return i < to ? src[i] : '';
  }

  /**
   * Tokenizes src[from, to) as Structured Text and appends {s, e, t} tokens to out.
   * st.cmt carries an open block comment ({kind: '(*' | '/*', depth}) across lines.
   * Token types: kw, type, fn, def, lit, str, cmt, prag.
   */
  function tokenizeST(src, from, to, st, out) {
    let i = from;
    let expectDef = false;
    let expectType = false;
    const push = (s, e, t) => { if (e > s) out.push({ s, e, t }); };

    const scanComment = (start, j) => {
      const open = st.cmt.kind;
      const close = open === '(*' ? '*)' : '*/';
      while (j < to) {
        if (src.startsWith(close, j)) {
          j += 2;
          if (--st.cmt.depth === 0) { st.cmt = null; break; }
        } else if (src.startsWith(open, j)) {
          j += 2;
          st.cmt.depth++;
        } else {
          j++;
        }
      }
      j = Math.min(j, to);
      push(start, j, 'cmt');
      return j;
    };

    if (st.cmt) i = scanComment(i, i);

    while (i < to) {
      const c = src[i];
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      const c2 = src[i + 1];
      if (c === '/' && c2 === '/') { push(i, to, 'cmt'); return; }
      if ((c === '(' || c === '/') && c2 === '*') {
        st.cmt = { kind: c + '*', depth: 1 };
        i = scanComment(i, i + 2);
        continue;
      }
      if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < to && src[j] !== c) j += src[j] === '$' ? 2 : 1;
        j = Math.min(j + 1, to);
        push(i, j, 'str');
        i = j;
        continue;
      }
      if (c === '{') {
        const j = src.indexOf('}', i);
        const e = j < 0 || j >= to ? to : j + 1;
        push(i, e, 'prag');
        i = e;
        continue;
      }
      if (c >= '0' && c <= '9') {
        const n = stickyLength(RE_NUM, src, i) || 1;
        push(i, Math.min(i + n, to), 'lit');
        i += n;
        continue;
      }
      if (c === '%') {
        const n = stickyLength(RE_ADDR, src, i);
        if (n > 1) { push(i, Math.min(i + n, to), 'lit'); i += n; } else { i++; }
        continue;
      }
      if (c === '_' || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')) {
        let e = i + stickyLength(RE_IDENT, src, i);
        if (src[e] === '#') {
          // Typed literal: T#1s, TIME#5ms, INT#16#FF, E_State#Idle
          e = Math.min(e + stickyLength(RE_TYPED, src, e), to);
          push(i, e, 'lit');
          i = e;
          expectDef = false;
          continue;
        }
        const up = src.slice(i, e).toUpperCase();
        let t = null;
        if (ST_KEYWORDS.has(up)) {
          t = 'kw';
          if (DEF_KEYWORDS.has(up)) expectDef = true;
          else if (!MODIFIERS.has(up)) expectDef = false;
          if (TYPE_REF_KEYWORDS.has(up)) expectType = true;
        } else if (ST_LITERALS.has(up)) {
          t = 'lit';
        } else if (ST_TYPES.has(up)) {
          t = 'type';
        } else if (expectDef) {
          t = 'def';
          expectDef = false;
        } else if (expectType) {
          t = 'type';
        } else if (ST_BUILTINS.has(up) || isConversion(up) || nextNonSpace(src, e, to) === '(') {
          t = 'fn';
        }
        if (t) push(i, e, t);
        i = e;
        continue;
      }
      i++;
    }
  }

  // ---------------------------------------------------------------------------
  // Line classifier: XML scaffolding vs. Structured Text inside CDATA
  // ---------------------------------------------------------------------------

  const OBJECT_TAGS = 'POU|DUT|GVL|Itf|Method|Property|Action|Transition|Get|Set';
  const HEADER_RE = new RegExp(`<(${OBJECT_TAGS})\\b[^>]*?\\bName="([^"]*)"`);
  const XMLISH_START_RE = /^\s*(?:<[A-Za-z/?!]|\]\]>)/;
  const LINEIDS_RE = /^<\/?LineIds?\b/;
  const SCAFFOLD_RE = new RegExp(
    '^(?:' + [
      '<\\?xml\\b.*',
      '<\\/?TcPlcObject\\b.*',
      `<\\/(?:Implementation|Declaration|ST|Folder|ObjectProperties|${OBJECT_TAGS})>`,
      '<(?:Implementation|ObjectProperties)\\s*\\/?>',
      '<Folder\\b.*',
      '<(?:ST|Declaration)><!\\[CDATA\\[(?:\\]\\]><\\/(?:ST|Declaration)>)?',
      '\\]\\]><\\/(?:ST|Declaration)>',
    ].join('|') + ')$'
  );
  const RE_XML_ATTR = /([A-Za-z_][\w.\-]*)\s*=\s*("[^"]*"|'[^']*')/g;

  function tokenizeXml(text, from, to, out) {
    const seg = text.slice(from, to);
    const header = HEADER_RE.exec(seg);
    const objTag = !!header;
    let last = 0;
    const push = (s, e, t) => { if (e > s) out.push({ s: from + s, e: from + e, t }); };
    if (header) {
      // Object headers such as <Method Name="Clear" Id="{...}"> read as "Method Clear".
      const tagStart = header.index + 1;
      push(0, tagStart, 'xml');
      push(tagStart, tagStart + header[1].length, 'xtag');
      last = tagStart + header[1].length;
    }
    RE_XML_ATTR.lastIndex = 0;
    let m;
    while ((m = RE_XML_ATTR.exec(seg))) {
      const name = m[1];
      const valueStart = m.index + m[0].length - m[2].length;
      if (name === 'Name' && objTag && header[2] !== header[1]) { // <Get Name="Get"> needs no second "Get"
        push(last, valueStart + 1, 'xml');
        push(valueStart + 1, valueStart + m[2].length - 1, 'xname');
        last = valueStart + m[2].length - 1;
      } else if (name === 'Id') {
        push(last, m.index, 'xml');
        push(m.index, m.index + m[0].length, 'noise');
        last = m.index + m[0].length;
      }
    }
    push(last, seg.length, 'xml');
  }

  function newState(cdata = null) {
    return { cdata, cmt: null };
  }

  function cloneState(s) {
    return { cdata: s.cdata, cmt: s.cmt && { kind: s.cmt.kind, depth: s.cmt.depth } };
  }

  /**
   * Classifies one line of a TwinCAT file. st.cdata is true inside CDATA, false outside and
   * null when unknown (a diff hunk starting in the middle of a file); st is updated in place.
   * Returns { tokens, code, noise: 'lineids' | 'scaffold' | null, header: {tag, name} | null };
   * code is true when the line holds Structured Text. Headers of the file's own object
   * (<POU>, <DUT>, <GVL>, <Itf>) count as scaffolding: the declaration names the object anyway.
   */
  function classifyLine(text, st) {
    const tokens = [];
    let codeChars = 0;
    const code = (s, e) => {
      if (e <= s) return;
      tokens.push({ s, e, t: 'code' });
      tokenizeST(text, s, e, st, tokens);
      if (/\S/.test(text.slice(s, e))) codeChars++;
    };

    if (st.cdata == null) {
      if (XMLISH_START_RE.test(text)) {
        st.cdata = /^\s*\]\]>/.test(text);
      } else if (text.includes(']]>')) {
        st.cdata = true;
      } else {
        code(0, text.length); // still unknown; most likely code
        return { tokens, code: codeChars > 0, noise: null, header: null };
      }
    }

    const n = text.length;
    let i = 0;
    for (;;) {
      if (st.cdata) {
        const j = text.indexOf(']]>', i);
        if (j < 0) { code(i, n); break; }
        code(i, j);
        tokens.push({ s: j, e: j + 3, t: 'xml' });
        st.cdata = false;
        st.cmt = null;
        i = j + 3;
      } else {
        if (i >= n) break;
        const j = text.indexOf('<![CDATA[', i);
        const e = j < 0 ? n : j + 9;
        tokenizeXml(text, i, e, tokens);
        if (j < 0) break;
        st.cdata = true;
        i = e;
      }
    }

    let noise = null;
    let header = null;
    if (codeChars === 0) {
      const trimmed = text.trim();
      if (LINEIDS_RE.test(trimmed)) {
        noise = 'lineids';
        tokens.length = 0;
        tokens.push({ s: 0, e: n, t: 'noise' });
      } else if (SCAFFOLD_RE.test(trimmed)) {
        noise = 'scaffold';
      } else {
        const m = HEADER_RE.exec(text);
        if (m && TOP_LEVEL_TAGS.has(m[1])) noise = 'scaffold';
        else if (m) header = { tag: m[1], name: m[2] };
      }
    }
    return { tokens, code: codeChars > 0, noise, header };
  }

  const TOP_LEVEL_TAGS = new Set(['POU', 'DUT', 'GVL', 'Itf']);
  const HEADER_LABELS = { Method: 'METHOD', Property: 'PROPERTY', Get: 'GET', Set: 'SET', Action: 'ACTION', Transition: 'TRANSITION' };

  /**
   * Plans how a classified line reads with its XML removed: object headers become
   * "METHOD Name", code lines lose their XML prefix and suffix, and every other line stays as
   * it is (graphical implementations are XML, and their changes should stay visible).
   * Returns { text, tokens, replacement, cuts } with tokens in the coordinates of the new text:
   * either the whole line is replaced, or the ranges in cuts ({s, e}) are removed from it.
   */
  function stripLine(text, res) {
    if (res.header) {
      const { tag, name } = res.header;
      const label = HEADER_LABELS[tag] || tag.toUpperCase();
      const withName = tag !== 'Get' && tag !== 'Set';
      const replacement = withName ? `${label} ${name}` : label;
      const tokens = [{ s: 0, e: label.length, t: 'xtag' }];
      if (withName) tokens.push({ s: label.length + 1, e: replacement.length, t: 'xname' });
      return { text: replacement, tokens, replacement, cuts: null };
    }
    if (!res.code) return { text, tokens: res.tokens, replacement: null, cuts: [] };
    const isXml = (t) => t.t === 'xml' || t.t === 'noise';
    const cuts = res.tokens.filter(isXml).sort((a, b) => a.s - b.s);
    let out = '';
    let i = 0;
    for (const c of cuts) { out += text.slice(i, c.s); i = c.e; }
    out += text.slice(i);
    const shift = (x) => cuts.reduce((d, c) => (c.e <= x ? d - (c.e - c.s) : d), x);
    const tokens = res.tokens.filter((t) => !isXml(t)).map((t) => ({ s: shift(t.s), e: shift(t.e), t: t.t }));
    return { text: out, tokens, replacement: null, cuts };
  }

  // Methods and properties carry their name in their declaration, which follows the header.
  const DECLARED_HEADERS = new Set(['Method', 'Property']);

  /**
   * Decides where object separators go once the XML is removed. A <Method> or <Property> header
   * would repeat the declaration right below it ("METHOD Clear" above "METHOD PRIVATE Clear :
   * BOOL"), so it is hidden and its separator moves to the next visible line on the same side.
   * Headers of accessors, actions and transitions, and headers that end a hunk, stay visible.
   * entries: [{ res, col } | { reset: true }] in display order, res from classifyLine.
   * Returns { hidden, heads }: sets of entry indexes to hide and to draw a separator above.
   */
  function foldHeaders(entries) {
    const hidden = new Set();
    const heads = new Set();
    const sameSide = (a, b) => a.col === b.col || a.col === 'u' || b.col === 'u';
    entries.forEach((e, i) => {
      if (e.reset || !e.res.header) return;
      if (DECLARED_HEADERS.has(e.res.header.tag)) {
        for (let j = i + 1; j < entries.length && !entries[j].reset; j++) {
          const n = entries[j];
          if (!sameSide(e, n) || n.res.noise || (n.res.header && DECLARED_HEADERS.has(n.res.header.tag))) continue;
          hidden.add(i);
          heads.add(j);
          return;
        }
      }
      heads.add(i);
    });
    return { hidden, heads };
  }

  /**
   * Finds hunk boundaries in GitHub's newer diff view from data-diff-line-key ("b:28-l:22-r:28"),
   * which carries a row's old (l) and new (r) line number. A changed line repeats the other side's
   * last number (a deletion "l:23-r:28" below "l:22-r:28"), so only a number that skips ahead
   * starts a new hunk. Returns a function that takes each row's key and says whether one starts there.
   */
  function lineKeyGaps() {
    let lastL = null;
    let lastR = null;
    const num = (s) => (/^\d+$/.test(s) ? Number(s) : null);
    return (key) => {
      const m = /l:(\w+)-r:(\w+)/.exec(key || '');
      if (!m) return false;
      const l = num(m[1]);
      const r = num(m[2]);
      const gap = (l != null && lastL != null && l > lastL + 1) || (r != null && lastR != null && r > lastR + 1);
      if (l != null) lastL = l;
      if (r != null) lastR = r;
      return gap;
    };
  }

  // ---------------------------------------------------------------------------
  // TwinCAT XML parser (small, position-aware) and object model
  // ---------------------------------------------------------------------------

  function decodeEntities(s) {
    return s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e) => {
      switch (e.toLowerCase()) {
        case 'lt': return '<';
        case 'gt': return '>';
        case 'amp': return '&';
        case 'quot': return '"';
        case 'apos': return "'";
        default: return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      }
    });
  }

  function parseXml(src) {
    const newlines = [];
    for (let k = src.indexOf('\n'); k >= 0; k = src.indexOf('\n', k + 1)) newlines.push(k);
    const lineAt = (pos) => {
      let lo = 0;
      let hi = newlines.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (newlines[mid] < pos) lo = mid + 1; else hi = mid;
      }
      return lo + 1;
    };

    const root = { name: '#root', attrs: {}, children: [], parent: null };
    let cur = root;
    let i = 0;
    while (i < src.length) {
      const lt = src.indexOf('<', i);
      if (lt < 0) break;
      if (src.startsWith('<![CDATA[', lt)) {
        const end = src.indexOf(']]>', lt + 9);
        const e = end < 0 ? src.length : end;
        const content = src.slice(lt + 9, e);
        if (cur.cdata == null) {
          cur.cdata = content;
          cur.cdataLine = lineAt(lt + 9);
        } else {
          cur.cdata += content; // TwinCAT splits "]]>" inside code into two CDATA sections
        }
        i = e + 3;
        continue;
      }
      if (src.startsWith('<!--', lt)) {
        const e = src.indexOf('-->', lt + 4);
        i = e < 0 ? src.length : e + 3;
        continue;
      }
      if (src[lt + 1] === '?' || src[lt + 1] === '!') {
        const e = src.indexOf('>', lt);
        i = e < 0 ? src.length : e + 1;
        continue;
      }
      let gt = lt + 1;
      let quote = null;
      while (gt < src.length) {
        const ch = src[gt];
        if (quote) { if (ch === quote) quote = null; } else if (ch === '"' || ch === "'") quote = ch; else if (ch === '>') break;
        gt++;
      }
      const raw = src.slice(lt + 1, gt);
      if (raw[0] === '/') {
        if (cur.parent) {
          cur.end = gt + 1;
          cur = cur.parent;
        }
        i = gt + 1;
        continue;
      }
      const selfClose = raw.endsWith('/');
      const body = selfClose ? raw.slice(0, -1) : raw;
      const nameMatch = /^[^\s/>]+/.exec(body);
      if (!nameMatch) { i = gt + 1; continue; }
      const attrs = {};
      const attrRe = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let am;
      const attrSrc = body.slice(nameMatch[0].length);
      while ((am = attrRe.exec(attrSrc))) attrs[am[1]] = decodeEntities(am[2] != null ? am[2] : am[3]);
      const el = { name: nameMatch[0], attrs, children: [], parent: cur, line: lineAt(lt), start: lt, end: gt + 1 };
      cur.children.push(el);
      if (!selfClose) cur = el;
      i = gt + 1;
    }
    return root;
  }

  const child = (el, name) => el && el.children.find((c) => c.name === name);

  function stripComments(code) {
    return code
      .replace(/\(\*[\s\S]*?\*\)/g, ' ')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\/\/[^\n]*/g, ' ')
      .replace(/\{[^}\n]*\}/g, ' ');
  }

  /** Reads the header of a declaration, e.g. "METHOD PRIVATE Foo : BOOL". */
  function signature(decl) {
    const clean = stripComments(decl || '');
    const m = /\b(PROGRAM|FUNCTION_BLOCK|FUNCTION|INTERFACE|METHOD|PROPERTY|TYPE|VAR_GLOBAL)\b([^\n;]*)/i.exec(clean);
    if (!m) return null;
    const keyword = m[1].toUpperCase();
    const rest = m[2].trim();
    const sig = { keyword, modifiers: [], name: '', returnType: '', tail: '' };
    if (keyword === 'VAR_GLOBAL') { sig.tail = rest; return sig; }
    const parts = rest.split(/\s+/).filter(Boolean);
    while (parts.length && MODIFIERS.has(parts[0].toUpperCase())) sig.modifiers.push(parts.shift().toUpperCase());
    const head = parts.join(' ');
    const nm = /^([A-Za-z_]\w*)\s*(.*)$/.exec(head);
    if (nm) {
      sig.name = nm[1];
      const tail = nm[2].trim();
      const rt = /^:\s*(.+)$/.exec(tail);
      if (rt) sig.returnType = rt[1].trim(); else sig.tail = tail;
    }
    if (keyword === 'TYPE') {
      const after = clean.slice(m.index + m[0].length);
      const def = (rest.replace(/^[A-Za-z_]\w*\s*/, '') + ' ' + after).replace(/^\s*:\s*/, '');
      if (/^\s*\(/.test(def)) sig.keyword = 'ENUM';
      else if (/^\s*STRUCT\b/i.test(def)) sig.keyword = 'STRUCT';
      else if (/^\s*UNION\b/i.test(def)) sig.keyword = 'UNION';
      else sig.keyword = 'ALIAS';
      sig.returnType = '';
      sig.tail = '';
    }
    return sig;
  }

  function codeBlock(el) {
    if (!el) return null;
    return { lang: 'ST', text: el.cdata || '', line: el.cdataLine || el.line };
  }

  function implementationBlock(impl, src) {
    if (!impl) return null;
    const st = child(impl, 'ST');
    if (st) return codeBlock(st);
    const other = impl.children[0];
    if (!other) return null;
    return { lang: other.name, raw: src.slice(other.start, other.end), line: other.line };
  }

  /**
   * Parses a TwinCAT PLC object file (.TcPOU, .TcDUT, .TcGVL, .TcIO) into
   * { kind, label, name, sections: [{ kind, label, name, meta, depth, decl, impl }] }.
   * Returns null if the text is not a TwinCAT PLC object.
   */
  function parseTwinCAT(src) {
    const root = parseXml(src);
    const top = child(root, 'TcPlcObject');
    const obj = top && top.children.find((c) => /^(POU|DUT|GVL|Itf)$/.test(c.name));
    if (!obj) return null;

    const sections = [];
    const declOf = (el) => codeBlock(child(el, 'Declaration'));
    const mainDecl = declOf(obj);
    const mainSig = signature(mainDecl && mainDecl.text);
    const defaultLabel = { POU: 'POU', DUT: 'TYPE', GVL: 'VAR_GLOBAL', Itf: 'INTERFACE' }[obj.name];
    let label = (mainSig && mainSig.keyword) || defaultLabel;
    if (obj.name === 'GVL') label = obj.attrs.ParameterList === 'True' ? 'PARAMETER LIST' : 'GVL';
    const mainMeta = mainSig ? [...mainSig.modifiers, mainSig.returnType ? ': ' + mainSig.returnType : '', mainSig.tail].filter(Boolean).join(' ') : '';
    sections.push({
      kind: obj.name, label, name: obj.attrs.Name || '', meta: mainMeta, depth: 0,
      decl: mainDecl, impl: implementationBlock(child(obj, 'Implementation'), src),
    });

    for (const c of obj.children) {
      const name = c.attrs.Name || '';
      if (c.name === 'Method') {
        const decl = declOf(c);
        const sig = signature(decl && decl.text);
        const meta = sig ? [...sig.modifiers, sig.returnType ? ': ' + sig.returnType : ''].filter(Boolean).join(' ') : '';
        sections.push({ kind: 'Method', label: 'METHOD', name, meta, depth: 0, decl, impl: implementationBlock(child(c, 'Implementation'), src) });
      } else if (c.name === 'Property') {
        const decl = declOf(c);
        const sig = signature(decl && decl.text);
        const meta = sig ? [...sig.modifiers, sig.returnType ? ': ' + sig.returnType : ''].filter(Boolean).join(' ') : '';
        sections.push({ kind: 'Property', label: 'PROPERTY', name, meta, depth: 0, decl, impl: null });
        for (const acc of c.children) {
          if (acc.name !== 'Get' && acc.name !== 'Set') continue;
          const accDecl = declOf(acc);
          sections.push({
            kind: acc.name, label: acc.name.toUpperCase(), name: `${name}.${acc.name}`, meta: '', depth: 1,
            decl: accDecl && accDecl.text.trim() ? accDecl : null,
            impl: implementationBlock(child(acc, 'Implementation'), src),
          });
        }
      } else if (c.name === 'Action' || c.name === 'Transition') {
        sections.push({ kind: c.name, label: c.name.toUpperCase(), name, meta: '', depth: 0, decl: null, impl: implementationBlock(child(c, 'Implementation'), src) });
      }
    }
    return { kind: obj.name, label, name: obj.attrs.Name || '', sections };
  }

  const core = { tokenizeST, classifyLine, stripLine, foldHeaders, lineKeyGaps, newState, cloneState, parseXml, parseTwinCAT, signature };

  if (typeof document === 'undefined') {
    if (typeof module === 'object' && module.exports) module.exports = core;
    return;
  }

  // ---------------------------------------------------------------------------
  // Browser part
  // ---------------------------------------------------------------------------

  const TC_FILE_RE = /\.(tcpou|tcdut|tcgvl|tcio)\b/i;
  const NAME = "Cat's Eye";
  const BRAND = { name: 'Zeugwerk', url: 'https://zeugwerk.at' };
  const STORAGE_KEY = 'catseye';
  const debug = { anyFile: false };

  const settings = Object.assign({ hl: true, xml: 'hide', view: 'tc' }, (() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (e) { return {}; }
  })());
  const saveSettings = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ } };

  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const cleanPath = (s) => (s || '').replace(/[\u200e\u200f]/g, '').trim();
  const isTcPath = (s) => debug.anyFile || TC_FILE_RE.test(cleanPath(s));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // Colours follow the host's theme tokens (GitHub Primer, Atlassian design tokens) and fall back to GitHub light.
  const MUTED = 'var(--fgColor-muted, var(--ds-text-subtlest, #59636e))';
  const COLORS = {
    code: 'var(--fgColor-default, var(--ds-text, #1f2328))',
    kw: 'var(--color-prettylights-syntax-keyword, var(--ds-text-accent-red, #cf222e))',
    type: 'var(--color-prettylights-syntax-entity-tag, var(--ds-text-accent-green, #116329))',
    fn: 'var(--color-prettylights-syntax-entity, var(--ds-text-accent-purple, #6639ba))',
    def: 'var(--color-prettylights-syntax-entity, var(--ds-text-accent-purple, #6639ba))',
    lit: 'var(--color-prettylights-syntax-constant, var(--ds-text-accent-blue, #0550ae))',
    str: 'var(--color-prettylights-syntax-string, var(--ds-text-accent-teal, #0a3069))',
    cmt: 'var(--color-prettylights-syntax-comment, var(--ds-text-subtlest, #59636e))',
    prag: 'var(--color-prettylights-syntax-variable, var(--ds-text-accent-orange, #953800))',
    xml: `color-mix(in srgb, ${MUTED} 40%, transparent)`,
    xtag: MUTED,
    xname: 'var(--fgColor-accent, var(--ds-link, #0969da))',
    noise: `color-mix(in srgb, ${MUTED} 22%, transparent)`,
  };
  const UI = {
    fg: 'var(--fgColor-default, var(--ds-text, #1f2328))',
    muted: MUTED,
    bg: 'var(--bgColor-default, var(--ds-surface, #ffffff))',
    bgMuted: 'var(--bgColor-muted, var(--ds-background-neutral-subtle, #f6f8fa))',
    border: 'var(--borderColor-default, var(--ds-border, #d1d9e0))',
    accent: 'var(--fgColor-accent, var(--ds-link, #0969da))',
    accentBg: 'var(--bgColor-accent-muted, var(--ds-background-selected, #ddf4ff))',
    mono: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
    sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif',
  };
  const HL_TYPES = Object.keys(COLORS);

  function installGlobalStyle() {
    if (document.getElementById('tcv-style')) return;
    const css = [
      ...HL_TYPES.map((t) => `::highlight(tcv-${t}) { color: ${COLORS[t]}; }`),
      `html[data-tcv-xml="hide"] [data-tcv-noise] { display: none !important; }`,
      `[data-tcv-mode="tc"] > :not(.tcv-host) { display: none !important; }`,
      `tr[data-tcv-head] > td[data-diff-cell="text"], tr[data-tcv-head] > td.diff-text-cell, tr[data-tcv-head] > td.blob-code, [data-qa="code-line"][data-tcv-head] { box-shadow: inset 0 1px 0 color-mix(in srgb, ${UI.accent} 50%, transparent); }`,
    ].join('\n');
    const style = document.createElement('style');
    style.id = 'tcv-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // In-place highlighting with the CSS Custom Highlight API
  // ---------------------------------------------------------------------------

  const highlightSupported = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';
  const registry = {};
  let lineCache = new WeakMap();
  const tracked = new Set();

  function ensureHighlights() {
    for (const t of HL_TYPES) {
      const key = `tcv-${t}`;
      let h = CSS.highlights.get(key);
      if (!h) {
        h = new Highlight();
        h.priority = t === 'code' ? 0 : t === 'noise' ? 2 : 1;
        CSS.highlights.set(key, h);
      }
      registry[t] = h;
    }
  }

  function buildRanges(el, tokens) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let pos = 0;
    let node;
    while ((node = walker.nextNode())) { nodes.push([node, pos]); pos += node.data.length; }
    const ranges = [];
    if (!nodes.length) return { ranges, first: null, last: null };
    for (const tk of tokens) {
      if (tk.e <= tk.s) continue;
      let a = 0;
      while (a < nodes.length - 1 && nodes[a + 1][1] <= tk.s) a++;
      let b = a;
      while (b < nodes.length - 1 && nodes[b + 1][1] < tk.e) b++;
      const r = document.createRange();
      try {
        r.setStart(nodes[a][0], tk.s - nodes[a][1]);
        r.setEnd(nodes[b][0], Math.min(tk.e - nodes[b][1], nodes[b][0].data.length));
      } catch (e) {
        continue;
      }
      ranges.push([tk.t, r]);
    }
    return { ranges, first: nodes[0][0], last: nodes[nodes.length - 1][0] };
  }

  function dropRanges(entry) {
    for (const [t, r] of entry.ranges) registry[t].delete(r);
  }

  function applyLine(el, text, tokens) {
    const key = text + '\u0000' + tokens.map((t) => `${t.s},${t.e},${t.t}`).join(';');
    const prev = lineCache.get(el);
    if (prev && prev.key === key && (!prev.first || (el.contains(prev.first) && el.contains(prev.last)))) return;
    if (prev) dropRanges(prev);
    const built = buildRanges(el, tokens);
    for (const [t, r] of built.ranges) registry[t].add(r);
    lineCache.set(el, { key, ranges: built.ranges, first: built.first, last: built.last });
    tracked.add(el);
  }

  function dropDetached() {
    for (const el of tracked) {
      if (el.isConnected) continue;
      const entry = lineCache.get(el);
      if (entry) dropRanges(entry);
      lineCache.delete(el);
      tracked.delete(el);
    }
    for (const node of changedNodes) if (!node.isConnected) changedNodes.delete(node);
  }

  function clearHighlights() {
    for (const t of HL_TYPES) if (registry[t]) registry[t].clear();
    lineCache = new WeakMap();
    tracked.clear();
    restoreAllText();
    for (const el of $$('[data-tcv-noise],[data-tcv-head]')) { el.removeAttribute('data-tcv-noise'); el.removeAttribute('data-tcv-head'); }
  }

  // Hide mode rewrites the text of diff lines, never their elements, which belong to the page.
  // Each rewritten text node remembers its original text, so lines can be re-read and restored.
  const nodeText = new WeakMap(); // Text -> { orig, shown }
  const changedNodes = new Set();

  function readLine(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const parts = [];
    let text = '';
    let node;
    while ((node = walker.nextNode())) {
      const saved = nodeText.get(node);
      // If the page has rewritten the node since, its current text is the original.
      const orig = saved && saved.shown === node.data ? saved.orig : node.data;
      parts.push({ node, orig });
      text += orig;
    }
    return { text, parts };
  }

  function showNodeText(node, orig, shown) {
    if (shown === orig) {
      if (changedNodes.has(node)) {
        if (node.data !== orig) node.data = orig;
        nodeText.delete(node);
        changedNodes.delete(node);
      }
      return;
    }
    if (node.data !== shown) node.data = shown;
    nodeText.set(node, { orig, shown });
    changedNodes.add(node);
  }

  /** Writes a stripLine plan into the line's text nodes; a plan without cuts restores the line. */
  function showLine(parts, plan) {
    if (plan.replacement != null) {
      parts.forEach((p, i) => showNodeText(p.node, p.orig, i === 0 ? plan.replacement : ''));
      return;
    }
    let pos = 0;
    for (const p of parts) {
      const start = pos;
      const end = pos + p.orig.length;
      pos = end;
      let out = '';
      let i = start;
      for (const c of plan.cuts) {
        if (c.e <= i || c.s >= end) continue;
        if (c.s > i) out += p.orig.slice(i - start, c.s - start);
        i = Math.min(c.e, end);
      }
      out += p.orig.slice(i - start);
      showNodeText(p.node, p.orig, out);
    }
  }

  function restoreAllText() {
    for (const node of changedNodes) {
      const saved = nodeText.get(node);
      if (saved && node.data === saved.shown) node.data = saved.orig;
      nodeText.delete(node);
    }
    changedNodes.clear();
  }

  function setAttr(el, name, value) {
    if (value) { if (el.getAttribute(name) !== value) el.setAttribute(name, value); } else if (el.hasAttribute(name)) el.removeAttribute(name);
  }

  // Each adapter lists the TwinCAT files of a page and their code lines in display order:
  // { el: element holding exactly the line's text, row: element to hide, kind: 'ctx' | 'add' | 'del',
  //   col: 'u' (unified) | 'l' | 'r' (split view) } or { reset: true } at a hunk boundary.
  const lineAdapters = [
    {
      // Commit pages and both pull request views: /pull/N/files and the newer /pull/N/changes.
      // The newer view generates its class names (diffTextCell__iDACzF), so cells are found by
      // their data-diff-* attributes, with the older fixed class names as a fallback.
      id: 'github-diff',
      files: () => $$('table[aria-label^="Diff for:"]').map((t) => ({ root: t, path: t.getAttribute('aria-label').slice(9) })),
      lines(file) {
        const out = [];
        let gap = lineKeyGaps();
        for (const tr of file.root.querySelectorAll('tr')) {
          const cells = tr.querySelectorAll('td[data-diff-cell="text"], td.diff-text-cell');
          if (!cells.length) {
            if (tr.querySelector('td.diff-hunk-cell, td[data-diff-cell="hunk"], td[class*="HunkCell"]')) {
              out.push({ reset: true });
              gap = lineKeyGaps();
            }
            continue;
          }
          // Line numbers also mark hunk boundaries where no hunk row is recognised.
          if (gap(cells[0].getAttribute('data-diff-line-key'))) out.push({ reset: true });
          cells.forEach((td, idx) => {
            const code = td.querySelector('code');
            const el = code && code.querySelector('[data-diff-text-inner], .diff-text-inner');
            if (!el) return;
            const type = code.getAttribute('data-diff-type') ||
              (code.classList.contains('addition') ? 'addition' : code.classList.contains('deletion') ? 'deletion' : '');
            const kind = type === 'addition' ? 'add' : type === 'deletion' ? 'del' : 'ctx';
            out.push({ el, row: tr, kind, col: cells.length > 1 ? (idx === 0 ? 'l' : 'r') : 'u' });
          });
        }
        return out;
      },
    },
    {
      id: 'github-classic-diff', // server-rendered pull request diffs
      files: () => $$('.js-file').filter((f) => f.querySelector('table.diff-table')).map((f) => ({
        root: f,
        path: f.getAttribute('data-tagsearch-path') || (f.querySelector('.file-header[data-path]') || f).getAttribute('data-path') || '',
      })),
      lines(file) {
        const out = [];
        const table = file.root.querySelector('table.diff-table');
        const split = table.classList.contains('file-diff-split');
        for (const tr of table.querySelectorAll('tr')) {
          if (tr.querySelector('.blob-code-hunk')) { out.push({ reset: true }); continue; }
          tr.querySelectorAll('td.blob-code').forEach((td, idx) => {
            const el = td.querySelector('.blob-code-inner');
            if (!el || td.classList.contains('blob-code-empty')) return;
            const kind = td.classList.contains('blob-code-addition') ? 'add' : td.classList.contains('blob-code-deletion') ? 'del' : 'ctx';
            out.push({ el, row: tr, kind, col: split ? (idx === 0 ? 'l' : 'r') : 'u' });
          });
        }
        return out;
      },
    },
    {
      id: 'github-blob', // the original XML view of a file
      rowHide: false,
      files: () => {
        if (!/\/blob\//.test(location.pathname)) return [];
        const root = document.querySelector('.react-code-lines');
        return root ? [{ root, path: decodeURIComponent(location.pathname) }] : [];
      },
      lines(file) {
        const els = $$('.react-file-line', file.root)
          .map((el) => ({ el, n: Number((/\d+/.exec(el.id || '') || [0])[0]) }))
          .sort((a, b) => a.n - b.n);
        const out = [];
        let prev = -1;
        for (const { el, n } of els) {
          if (n !== prev + 1) out.push({ reset: true, cdata: n === 1 ? false : null });
          out.push({ el, kind: 'ctx', col: 'u' });
          prev = n;
        }
        return out;
      },
    },
    {
      id: 'bitbucket-diff', // Bitbucket Cloud pull requests and commits
      files: () => $$('article[data-qa="branch-diff-file"]').map((a) => ({
        root: a,
        path: ((a.querySelector('[data-qa="bk-filepath"]') || {}).textContent || '') + ' ' + (a.getAttribute('aria-label') || ''),
      })),
      lines(file) {
        const out = [];
        for (const chunk of file.root.querySelectorAll('.diff-chunk')) {
          out.push({ reset: true });
          for (const line of chunk.querySelectorAll('[data-qa="code-line"]')) {
            const spans = line.querySelectorAll('.code-diff');
            spans.forEach((el, idx) => {
              const t = el.getAttribute('data-line-type');
              const kind = t === '+' ? 'add' : t === '-' ? 'del' : 'ctx';
              out.push({ el, row: line, kind, col: spans.length > 1 ? (idx ? 'r' : 'l') : 'u' });
            });
          }
        }
        return out;
      },
    },
  ];

  function processFile(adapter, file) {
    let sOld = newState();
    let sNew = newState();
    const strip = settings.xml === 'hide' && adapter.rowHide !== false;
    const entries = [];
    for (const rec of adapter.lines(file)) {
      if (rec.reset) {
        sOld = newState(rec.cdata);
        sNew = newState(rec.cdata);
        entries.push({ reset: true });
        continue;
      }
      const { text, parts } = readLine(rec.el);
      const st = rec.kind === 'del' || rec.col === 'l' ? sOld : sNew;
      const res = classifyLine(text, st);
      if (rec.kind === 'ctx' && rec.col === 'u') sOld = cloneState(sNew);
      const plan = strip ? stripLine(text, res) : { text, tokens: res.tokens, replacement: null, cuts: [] };
      showLine(parts, plan);
      applyLine(rec.el, plan.text, plan.tokens);
      entries.push({ row: rec.row, res, col: rec.col });
    }
    if (adapter.rowHide === false) return;

    // A row is hidden only when every cell in it is (split view has two cells per row).
    const folded = strip ? foldHeaders(entries) : null;
    const rows = new Map();
    entries.forEach((e, i) => {
      if (e.reset || !e.row) return;
      const noise = e.res.noise || (folded && folded.hidden.has(i) ? 'header' : null);
      const head = folded ? folded.heads.has(i) : !!e.res.header;
      const prev = rows.get(e.row);
      rows.set(e.row, {
        noise: prev ? (prev.noise && noise ? prev.noise : null) : noise,
        head: (prev && prev.head) || head,
      });
    });
    for (const [row, v] of rows) {
      setAttr(row, 'data-tcv-noise', v.noise);
      setAttr(row, 'data-tcv-head', v.head ? '1' : null);
    }
  }

  // ---------------------------------------------------------------------------
  // Readable view for file pages
  // ---------------------------------------------------------------------------

  // mount() returns the element that holds the host's code view. The panel is inserted as its first
  // child; in the readable mode every other child is hidden. framed: false where the host already
  // draws a border around that element.
  const viewAdapters = [
    {
      id: 'github-blob',
      framed: false,
      match: () => /^\/[^/]+\/[^/]+\/blob\//.test(location.pathname) && isTcPath(location.pathname),
      mount: () => document.querySelector('section[aria-labelledby*="file-name-id"]'),
      async text() {
        // The page keeps the file text in a hidden textarea. After in-app navigation it can still
        // hold the previous file for a moment, so wait until it names the object of this file
        // (TwinCAT names files after their object) and fall back to the raw file.
        const base = decodeURIComponent(location.pathname.split('/').pop()).replace(/\.[^.]+$/, '');
        for (let i = 0; i < 10; i++) {
          const ta = document.getElementById('read-only-cursor-text-area');
          if (ta && ta.value.includes(`Name="${base}"`)) return ta.value;
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
        const r = await fetch(location.pathname.replace('/blob/', '/raw/'), { credentials: 'same-origin' });
        if (!r.ok) throw new Error(`Could not load the file (HTTP ${r.status})`);
        return r.text();
      },
      lineHash: (n) => `#L${n}`,
    },
    {
      id: 'bitbucket-src',
      framed: false,
      match: () => /^\/[^/]+\/[^/]+\/src\//.test(location.pathname) && isTcPath(location.pathname),
      mount: () => document.querySelector('[data-qa="bk-file__content"]'),
      async text() {
        const url = location.pathname.replace(/^(\/[^/]+\/[^/]+)\/src\//, '$1/raw/');
        const r = await fetch(url, { credentials: 'same-origin' });
        if (!r.ok) throw new Error(`Could not load the file (HTTP ${r.status})`);
        return r.text();
      },
      lineHash: (n) => `#lines-${n}`,
    },
    {
      id: 'raw',
      framed: true,
      match: () => document.contentType === 'text/plain' && isTcPath(location.pathname),
      mount: () => document.body,
      async text() { return (document.querySelector('body > pre') || document.body).textContent; },
      lineHash: null,
    },
  ];

  const PANEL_CSS = `
    :host { display: block; }
    .panel.framed { margin: 0 0 16px; }
    .panel { font: 14px/1.5 ${UI.sans}; color: ${UI.fg}; background: ${UI.bg}; border: 1px solid ${UI.border}; border-radius: 6px; }
    .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 6px 12px; background: ${UI.bgMuted}; border-bottom: 1px solid ${UI.border}; border-radius: 6px 6px 0 0; }
    .panel.xml .bar { border-radius: 6px; }
    .panel.xml .body, .panel.xml .tools { display: none; }
    .panel.frameless { border: 0; border-radius: 0; }
    .panel.frameless .bar { border-radius: 0; }
    .panel.framed.xml .bar { border-bottom: 0; }
    .brand { font-size: 12px; font-weight: 600; color: ${UI.muted}; }
    .title { font: 13px/20px ${UI.mono}; }
    .title b { color: ${COLORS.kw}; font-weight: 600; }
    .spacer { flex: 1; }
    .by { font-size: 12px; color: ${UI.muted}; text-decoration: none; }
    .by:hover { color: ${UI.accent}; text-decoration: underline; }
    .seg { display: inline-flex; border: 1px solid ${UI.border}; border-radius: 6px; overflow: hidden; }
    button { font: 12px/18px ${UI.sans}; color: ${UI.fg}; background: transparent; border: 0; padding: 2px 10px; cursor: pointer; }
    .seg button + button { border-left: 1px solid ${UI.border}; }
    .seg button.on { background: ${UI.accentBg}; color: ${UI.accent}; font-weight: 600; }
    .link { color: ${UI.accent}; padding: 2px 4px; }
    .link:hover { text-decoration: underline; }
    .outline { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 6px; padding: 8px 12px; border-bottom: 1px solid ${UI.border}; font-size: 12px; }
    .outline .grp { color: ${UI.muted}; margin: 0 2px 0 8px; }
    .outline .grp:first-child { margin-left: 0; }
    .outline a { font-family: ${UI.mono}; color: ${UI.accent}; text-decoration: none; padding: 0 6px; border-radius: 10px; background: ${UI.accentBg}; }
    .outline a:hover { text-decoration: underline; }
    details.obj { border-top: 1px solid ${UI.border}; }
    details.obj.first { border-top: 0; }
    summary { display: flex; align-items: center; gap: 8px; padding: 6px 12px; cursor: pointer; list-style: none; user-select: none; }
    summary::-webkit-details-marker { display: none; }
    summary::before { content: ''; width: 0; height: 0; border-left: 5px solid ${UI.muted}; border-top: 4px solid transparent; border-bottom: 4px solid transparent; transition: transform .1s; }
    details[open] > summary::before { transform: rotate(90deg); }
    details.d1 > summary { padding-left: 36px; }
    summary:hover { background: ${UI.bgMuted}; }
    .badge { font: 600 10px/16px ${UI.mono}; letter-spacing: .04em; padding: 0 6px; border-radius: 4px; background: ${UI.bgMuted}; color: ${UI.muted}; border: 1px solid ${UI.border}; }
    .badge.k-Method { color: ${COLORS.lit}; }
    .badge.k-Property, .badge.k-Get, .badge.k-Set { color: ${COLORS.fn}; }
    .badge.k-Action { color: ${COLORS.prag}; }
    .badge.k-Transition { color: ${COLORS.type}; }
    .badge.main { color: ${COLORS.kw}; }
    .name { font: 600 13px/20px ${UI.mono}; }
    .meta { font: 12px/20px ${UI.mono}; color: ${UI.muted}; }
    .cap { font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: ${UI.muted}; padding: 6px 12px 0 60px; }
    pre.code { margin: 0; padding: 2px 0 8px; font: 12px/20px ${UI.mono}; tab-size: 4; -moz-tab-size: 4; white-space: pre; overflow-x: auto; color: ${COLORS.code}; }
    .blk.decl pre.code { background: color-mix(in srgb, ${UI.bgMuted} 60%, transparent); }
    .l { min-height: 20px; padding-right: 16px; }
    .l::before { content: attr(data-n); display: inline-block; width: 40px; margin-right: 16px; text-align: right; color: color-mix(in srgb, ${UI.muted} 60%, transparent); user-select: none; cursor: pointer; }
    .l:hover { background: ${UI.bgMuted}; }
    .l:hover::before { color: ${UI.muted}; }
    .empty { font-size: 12px; color: ${UI.muted}; font-style: italic; padding: 2px 12px 8px 60px; }
    .title.note { color: ${UI.muted}; }
    .title.err { color: ${COLORS.kw}; font-family: ${UI.sans}; }
    details.raw > summary { padding-left: 60px; font-size: 12px; color: ${UI.muted}; }
    details.raw pre.code { color: ${UI.muted}; padding-left: 60px; }
    ${HL_TYPES.filter((t) => t !== 'code').map((t) => `.t-${t} { color: ${COLORS[t]}; }`).join('\n')}
  `;

  function highlightHtml(text, startLine) {
    const lines = text.split(/\r?\n/);
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    const st = newState(true);
    return lines.map((ln, idx) => {
      const toks = [];
      tokenizeST(ln, 0, ln.length, st, toks);
      let html = '';
      let pos = 0;
      for (const t of toks) {
        if (t.s > pos) html += esc(ln.slice(pos, t.s));
        html += `<span class="t-${t.t}">${esc(ln.slice(t.s, t.e))}</span>`;
        pos = t.e;
      }
      html += esc(ln.slice(pos));
      return `<div class="l" data-n="${idx + 1}" data-f="${startLine + idx}">${html}</div>`;
    }).join('');
  }

  function blockHtml(block, caption, cls) {
    if (!block) return '';
    if (block.lang !== 'ST') {
      return `<div class="blk ${cls}"><div class="cap">${caption} \u00b7 ${esc(block.lang)}</div>` +
        `<details class="raw"><summary>Graphical implementation, shown as XML</summary><pre class="code">${esc(block.raw)}</pre></details></div>`;
    }
    if (!block.text.trim()) {
      return cls === 'impl' ? `<div class="blk ${cls}"><div class="cap">${caption}</div><div class="empty">empty</div></div>` : '';
    }
    return `<div class="blk ${cls}"><div class="cap">${caption}</div><pre class="code">${highlightHtml(block.text, block.line)}</pre></div>`;
  }

  function modelHtml(model) {
    const groups = [['Method', 'Methods'], ['Property', 'Properties'], ['Action', 'Actions'], ['Transition', 'Transitions']];
    let outline = '';
    for (const [kind, title] of groups) {
      const items = model.sections.map((s, i) => [s, i]).filter(([s]) => s.kind === kind);
      if (!items.length) continue;
      outline += `<span class="grp">${title}</span>` + items.map(([s, i]) => `<a href="#" data-goto="${i}">${esc(s.name)}</a>`).join('');
    }
    const sections = model.sections.map((s, i) => {
      const badgeCls = i === 0 ? 'main' : `k-${s.kind}`;
      return `<details class="obj d${s.depth}${i === 0 ? ' first' : ''}" open data-i="${i}">` +
        `<summary><span class="badge ${badgeCls}">${esc(s.label)}</span><span class="name">${esc(s.name)}</span>` +
        (s.meta ? `<span class="meta">${esc(s.meta)}</span>` : '') + `</summary>` +
        blockHtml(s.decl, 'Declaration', 'decl') + blockHtml(s.impl, 'Implementation', 'impl') +
        `</details>`;
    }).join('');
    return (outline ? `<nav class="outline">${outline}</nav>` : '') + sections;
  }

  let view = null;

  function teardownView() {
    if (!view) return;
    view.host.remove();
    view.mount.removeAttribute('data-tcv-mode');
    view = null;
  }

  function applyViewMode() {
    if (!view) return;
    const tc = settings.view === 'tc' && view.ok;
    setAttr(view.mount, 'data-tcv-mode', tc ? 'tc' : 'xml');
    view.shadow.querySelector('.panel').classList.toggle('xml', !tc);
    for (const b of view.shadow.querySelectorAll('[data-view]')) b.classList.toggle('on', b.dataset.view === (tc ? 'tc' : 'xml'));
  }

  function setViewMode(mode) {
    const wasReadable = view && view.mount.getAttribute('data-tcv-mode') === 'tc';
    settings.view = mode;
    saveSettings();
    applyViewMode();
    // Editors such as Monaco measure themselves on resize; tell them they are visible again.
    if (wasReadable && mode === 'xml') window.dispatchEvent(new Event('resize'));
  }

  function showViewMessage(shadow, text, cls) {
    const title = shadow.querySelector('.title');
    title.className = `title ${cls}`;
    title.textContent = text;
    shadow.querySelector('.seg').remove();
  }

  function updateView() {
    const ad = viewAdapters.find((a) => a.match());
    const key = ad ? ad.id + location.pathname : null;
    if (view && (view.key !== key || !view.host.isConnected || !view.mount.isConnected)) teardownView();
    if (!ad) return;
    if (view) { applyViewMode(); return; }
    const mount = ad.mount();
    if (!mount) return;

    const host = document.createElement('div');
    host.className = 'tcv-host';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${PANEL_CSS}</style><div class="panel ${ad.framed ? 'framed' : 'frameless'}"><div class="bar">` +
      `<span class="brand">${NAME}</span><span class="title">Loading\u2026</span><span class="spacer"></span>` +
      `<span class="tools"></span>` +
      `<span class="seg"><button data-view="tc">Readable</button><button data-view="xml">XML</button></span>` +
      `<a class="by" href="${BRAND.url}" target="_blank" rel="noopener">by ${BRAND.name}</a>` +
      `</div><div class="body"></div></div>`;
    mount.insertBefore(host, mount.firstChild);
    view = { key, host, mount, shadow, ad, ok: false };
    const myView = view;

    shadow.addEventListener('click', (ev) => {
      const t = ev.target;
      if (t.dataset && t.dataset.view) { setViewMode(t.dataset.view); return; }
      if (t.dataset && t.dataset.act) {
        for (const d of shadow.querySelectorAll('details.obj')) d.open = t.dataset.act === 'expand';
        return;
      }
      if (t.dataset && t.dataset.goto) {
        ev.preventDefault();
        const d = shadow.querySelector(`details.obj[data-i="${t.dataset.goto}"]`);
        if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        return;
      }
      const line = t.closest && t.closest('.l');
      if (line && ad.lineHash && ev.offsetX < 56) {
        setViewMode('xml');
        location.hash = ad.lineHash(line.dataset.f);
      }
    });
    applyViewMode();

    ad.text().then((text) => {
      if (view !== myView) return;
      const model = parseTwinCAT(text);
      const body = shadow.querySelector('.body');
      if (!model) {
        showViewMessage(shadow, 'not a TwinCAT PLC object', 'note');
        return;
      }
      shadow.querySelector('.title').innerHTML = `<b>${esc(model.label)}</b> ${esc(model.name)}`;
      if (model.sections.length > 1) {
        shadow.querySelector('.tools').innerHTML = '<button class="link" data-act="expand">Expand all</button><button class="link" data-act="collapse">Collapse all</button>';
      }
      body.innerHTML = modelHtml(model);
      if (ad.lineHash) {
        for (const l of body.querySelectorAll('.l')) l.title = `Line ${l.dataset.f} of the file; click the number to open it in the XML view`;
      }
      myView.ok = true;
      applyViewMode();
    }).catch((err) => {
      if (view !== myView) return;
      showViewMessage(shadow, err.message || String(err), 'err');
    });
  }

  // ---------------------------------------------------------------------------
  // Floating settings button (diff pages)
  // ---------------------------------------------------------------------------

  let pill = null;

  function updatePill(show) {
    if (!show) { if (pill) pill.host.style.display = 'none'; return; }
    if (!pill) {
      const host = document.createElement('div');
      host.className = 'tcv-pill';
      host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483000;';
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>
        .wrap { font: 12px/1.5 ${UI.sans}; color: ${UI.fg}; }
        button { font: inherit; color: inherit; cursor: pointer; }
        .main { border: 1px solid ${UI.border}; background: ${UI.bg}; border-radius: 999px; padding: 4px 12px; font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.15); }
        .main.off { color: ${UI.muted}; }
        .pop { position: absolute; left: 0; bottom: 36px; min-width: 240px; padding: 10px 12px; background: ${UI.bg}; border: 1px solid ${UI.border}; border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.2); }
        .pop[hidden] { display: none; }
        .ttl { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-weight: 600; margin-bottom: 6px; }
        .by { font-weight: 400; color: ${UI.muted}; text-decoration: none; }
        .by:hover { color: ${UI.accent}; text-decoration: underline; }
        label, .row { display: flex; align-items: center; gap: 6px; margin: 6px 0; }
        .row { justify-content: space-between; }
        .seg { display: inline-flex; border: 1px solid ${UI.border}; border-radius: 6px; overflow: hidden; }
        .seg button { border: 0; background: transparent; padding: 1px 10px; }
        .seg button + button { border-left: 1px solid ${UI.border}; }
        .seg button.on { background: ${UI.accentBg}; color: ${UI.accent}; font-weight: 600; }
        .hint { color: ${UI.muted}; margin-top: 6px; max-width: 240px; }
      </style><div class="wrap">
        <div class="pop" hidden>
          <div class="ttl"><span>${NAME}</span><a class="by" href="${BRAND.url}" target="_blank" rel="noopener">by ${BRAND.name}</a></div>
          <label><input type="checkbox" data-k="hl"> Highlight Structured Text</label>
          <div class="row">XML scaffolding <span class="seg"><button data-xml="dim">Dim</button><button data-xml="hide">Hide</button></span></div>
          <div class="hint">Hide removes the XML from diffs and marks where each method starts.</div>
        </div>
        <button class="main" title="${NAME} settings">TwinCAT</button>
      </div>`;
      shadow.addEventListener('click', (ev) => {
        const t = ev.target;
        if (t.classList.contains('main')) { shadow.querySelector('.pop').hidden = !shadow.querySelector('.pop').hidden; return; }
        if (t.dataset.xml) { settings.xml = t.dataset.xml; saveSettings(); refresh(); }
      });
      shadow.addEventListener('change', (ev) => {
        if (ev.target.dataset.k === 'hl') { settings.hl = ev.target.checked; saveSettings(); refresh(); }
      });
      document.body.appendChild(host);
      pill = { host, shadow };
    }
    pill.host.style.display = '';
    pill.shadow.querySelector('[data-k="hl"]').checked = settings.hl;
    pill.shadow.querySelector('.main').classList.toggle('off', !settings.hl);
    for (const b of pill.shadow.querySelectorAll('[data-xml]')) b.classList.toggle('on', b.dataset.xml === settings.xml);
  }

  // ---------------------------------------------------------------------------
  // Scheduling
  // ---------------------------------------------------------------------------

  function scan() {
    installGlobalStyle();
    setAttr(document.documentElement, 'data-tcv-xml', settings.hl ? settings.xml : null);
    try { updateView(); } catch (e) { console.warn(`[${NAME}] view`, e); }

    let found = 0;
    if (highlightSupported && settings.hl) {
      ensureHighlights();
      dropDetached();
      for (const ad of lineAdapters) {
        let files = [];
        try { files = ad.files(); } catch (e) { console.warn(`[${NAME}]`, ad.id, e); }
        for (const f of files) {
          if (!isTcPath(f.path)) continue;
          try { processFile(ad, f); if (ad.rowHide !== false) found++; } catch (e) { console.warn(`[${NAME}]`, ad.id, e); }
        }
      }
    } else if (highlightSupported) {
      for (const ad of lineAdapters) {
        try { if (ad.rowHide !== false && ad.files().some((f) => isTcPath(f.path))) found++; } catch (e) { /* ignore */ }
      }
    }
    updatePill(found > 0);
  }

  let timer = null;
  function queueScan(delay = 150) {
    if (timer) return;
    timer = setTimeout(() => { timer = null; scan(); }, delay);
  }

  function refresh() {
    if (highlightSupported) { ensureHighlights(); clearHighlights(); }
    scan();
  }

  if (!highlightSupported) console.info(`[${NAME}] CSS Custom Highlight API not available: diffs stay unhighlighted, file views still work.`);

  new MutationObserver((mutations) => {
    for (const m of mutations) {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (t && (t.closest('.tcv-host') || t.closest('.tcv-pill'))) continue;
      queueScan();
      return;
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  const version =(typeof GM_info === 'object' && GM_info.script && GM_info.script.version) || 'dev';
  window.CatsEye = { version, core, settings, debug, refresh };
  scan();
})();
