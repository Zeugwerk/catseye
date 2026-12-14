'use strict';

// Run from the repository root with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const core = require('../catseye.user.js');

const SAMPLE = fs.readFileSync(path.join(__dirname, 'fixtures', 'FB_Sample.TcPOU'), 'utf8');
const SAMPLE_LINES = SAMPLE.split(/\r?\n/);

/** Tokens of one line as "type:text" strings, ignoring the base 'code' ranges. */
function tokensOf(text, tokens) {
  return tokens.filter((t) => t.t !== 'code').map((t) => `${t.t}:${text.slice(t.s, t.e)}`);
}

function stTokens(lines) {
  const st = core.newState(true);
  return lines.map((line) => {
    const out = [];
    core.tokenizeST(line, 0, line.length, st, out);
    return tokensOf(line, out);
  });
}

test('tokenizer: declarations, types and literals', () => {
  const [def, str, lits, addr] = stTokens([
    'FUNCTION_BLOCK FB_Sample EXTENDS FB_Base IMPLEMENTS I_A, I_B',
    "  sText : STRING(80) := 'it$'s // not a comment';",
    '  t : TIME := T#1S500MS; n : DWORD := 16#FFFF_0000; e : E_State := E_State#Idle; r := 1.5E-3;',
    '  bInput AT %IX0.1 : BOOL;',
  ]);
  assert.deepEqual(def, ['kw:FUNCTION_BLOCK', 'def:FB_Sample', 'kw:EXTENDS', 'type:FB_Base', 'kw:IMPLEMENTS', 'type:I_A', 'type:I_B']);
  assert.deepEqual(str, ['type:STRING', 'lit:80', "str:'it$'s // not a comment'"]);
  assert.deepEqual(lits, ['type:TIME', 'lit:T#1S500MS', 'type:DWORD', 'lit:16#FFFF_0000', 'lit:E_State#Idle', 'lit:1.5E-3']);
  assert.deepEqual(addr, ['kw:AT', 'lit:%IX0.1', 'type:BOOL']);
});

test('tokenizer: nested block comments continue across lines', () => {
  const [first, second, third] = stTokens(['(* outer (* nested *)', '   still a comment *) x := 1;', 'y := 2; /* block */']);
  assert.deepEqual(first, ['cmt:(* outer (* nested *)']);
  assert.deepEqual(second, ['cmt:   still a comment *)', 'lit:1']);
  assert.deepEqual(third, ['lit:2', 'cmt:/* block */']);
});

test('tokenizer: calls, conversions, pragmas and method headers', () => {
  const [call, pragma, method] = stTokens([
    'x := DWORD_TO_UDINT(n) + TO_INT(y) + nTimeout_TO_Value + fb.Run (a := 1);',
    "{attribute 'hide'}",
    'METHOD PUBLIC ABSTRACT Foo : BOOL',
  ]);
  assert.deepEqual(call, ['fn:DWORD_TO_UDINT', 'fn:TO_INT', 'fn:Run', 'lit:1']);
  assert.deepEqual(pragma, ["prag:{attribute 'hide'}"]);
  assert.deepEqual(method, ['kw:METHOD', 'kw:PUBLIC', 'kw:ABSTRACT', 'def:Foo', 'type:BOOL']);
});

test('classifier: whole file from the first line', () => {
  const st = core.newState(false);
  const res = SAMPLE_LINES.map((line) => ({ line, ...core.classifyLine(line, st) }));
  const find = (needle) => res.find((r) => r.line.includes(needle));

  const decl = find('<Declaration><![CDATA[{attribute');
  assert.deepEqual(tokensOf(decl.line, decl.tokens), ['xml:    <Declaration><![CDATA[', "prag:{attribute 'hide_all_locals'}"]);

  const fb = find('FUNCTION_BLOCK FB_Sample');
  assert.deepEqual(tokensOf(fb.line, fb.tokens).slice(0, 2), ['kw:FUNCTION_BLOCK', 'def:FB_Sample']);

  const endDecl = find('END_VAR]]></Declaration>');
  assert.deepEqual(tokensOf(endDecl.line, endDecl.tokens), ['kw:END_VAR', 'xml:]]>', 'xml:</Declaration>']);

  const comment = find('still a comment');
  assert.equal(tokensOf(comment.line, comment.tokens)[0], 'cmt:   still a comment *)');

  const method = find('<Method Name="Process"');
  assert.deepEqual(method.header, { tag: 'Method', name: 'Process' });
  assert.deepEqual(tokensOf(method.line, method.tokens).slice(0, 4), ['xml:    <', 'xtag:Method', 'xml: Name="', 'xname:Process']);
  const get = find('<Get Name="Get"');
  assert.ok(tokensOf(get.line, get.tokens).includes('xtag:Get'));
  assert.ok(!get.tokens.some((t) => t.t === 'xname'), 'accessor names repeat the tag and stay faint');
  assert.ok(method.tokens.some((t) => t.t === 'noise'), 'the Id attribute is dimmed further');

  assert.equal(find('<POU Name="FB_Sample"').noise, 'scaffold', 'the file object header is scaffolding');
  assert.equal(find('</Implementation>').noise, 'scaffold');
  assert.equal(find('<?xml').noise, 'scaffold');
  assert.equal(find('<LineIds Name="FB_Sample">').noise, 'lineids');
  assert.equal(find('<LineId Id="9"').noise, 'lineids');
  assert.equal(find('<Declaration><![CDATA[]]></Declaration>').noise, 'scaffold');
  assert.equal(find('PROPERTY PUBLIC Count').noise, null);
});

test('classifier: a hunk that starts inside a CDATA section', () => {
  const start = SAMPLE_LINES.findIndex((l) => l.includes('nCount := nCount + 1'));
  const st = core.newState(); // unknown, as at the top of a diff hunk
  const res = SAMPLE_LINES.slice(start, start + 4).map((line) => ({ line, ...core.classifyLine(line, st) }));
  assert.deepEqual(tokensOf(res[0].line, res[0].tokens), ['lit:1']);
  assert.deepEqual(tokensOf(res[2].line, res[2].tokens), ['kw:END_IF', 'xml:]]>', 'xml:</ST>']);
  assert.equal(res[3].noise, 'scaffold');
  assert.equal(st.cdata, false);
});

test('classifier: a hunk that starts on XML', () => {
  const st = core.newState();
  const r = core.classifyLine('    <Implementation>', st);
  assert.equal(st.cdata, false);
  assert.equal(r.noise, 'scaffold');
  const code = core.classifyLine('      <ST><![CDATA[IF a THEN', st);
  assert.deepEqual(tokensOf('      <ST><![CDATA[IF a THEN', code.tokens), ['xml:      <ST><![CDATA[', 'kw:IF', 'kw:THEN']);
  assert.equal(st.cdata, true);
});

test('stripLine: XML removed from code lines, headers rewritten', () => {
  const st = core.newState(false);
  const strip = (line) => {
    const res = core.classifyLine(line, st);
    const out = core.stripLine(line, res);
    return { text: out.text, tokens: tokensOf(out.text, out.tokens), replacement: out.replacement };
  };
  strip('  <POU Name="FB_Sample" Id="{x}">');
  assert.deepEqual(strip('    <Declaration><![CDATA[FUNCTION_BLOCK FB_Sample'), {
    text: 'FUNCTION_BLOCK FB_Sample', tokens: ['kw:FUNCTION_BLOCK', 'def:FB_Sample'], replacement: null,
  });
  assert.equal(strip('  nCount : UDINT; // count').text, '  nCount : UDINT; // count');
  assert.deepEqual(strip('END_VAR]]></Declaration>'), { text: 'END_VAR', tokens: ['kw:END_VAR'], replacement: null });
  assert.deepEqual(strip('    <Method Name="Process" Id="{y}">'), {
    text: 'METHOD Process', tokens: ['xtag:METHOD', 'xname:Process'], replacement: 'METHOD Process',
  });
  assert.equal(strip('      <Get Name="Get" Id="{z}">').text, 'GET');
  assert.deepEqual(strip('        <ST><![CDATA[Count := nCount;]]></ST>').tokens, []);
  assert.equal(strip('        <ST><![CDATA[x := 1;]]></ST>').text, 'x := 1;');
  // Lines without Structured Text keep their XML (graphical implementations stay reviewable).
  assert.equal(strip('    <Implementation>').text, '    <Implementation>');
  assert.equal(strip('        <XmlArchive>').text, '        <XmlArchive>');
});

test('foldHeaders: method and property headers give way to their declaration', () => {
  const st = core.newState(false);
  const entries = SAMPLE_LINES.map((line) => ({ line, res: core.classifyLine(line, st), col: 'u' }));
  const { hidden, heads } = core.foldHeaders(entries);
  const at = (needle) => entries.findIndex((e) => e.line.includes(needle));

  const method = at('<Method Name="Process"');
  assert.ok(hidden.has(method), 'the method header is hidden');
  assert.ok(heads.has(method + 1) && entries[method + 1].line.includes('METHOD PRIVATE Process'), 'the separator moves to the declaration');

  const property = at('<Property Name="Count"');
  assert.ok(hidden.has(property));
  assert.ok(heads.has(property + 1));

  for (const needle of ['<Get Name="Get"', '<Action Name="Reset"', '<Transition Name="Done"']) {
    assert.ok(!hidden.has(at(needle)) && heads.has(at(needle)), `${needle} stays as a header`);
  }
});

test('foldHeaders: a header at the end of a hunk stays, sides are kept apart', () => {
  const res = (line) => core.classifyLine(line, core.newState(false));
  const header = { res: res('    <Method Name="Run" Id="{1}">'), col: 'u' };
  const end = core.foldHeaders([header, { reset: true }, { res: res('    <Implementation>'), col: 'u' }]);
  assert.ok(!end.hidden.has(0) && end.heads.has(0));

  // Split view: the declaration on the right side does not fold the left header.
  const decl = { res: core.classifyLine('METHOD Run : BOOL', core.newState(true)), col: 'r' };
  const split = core.foldHeaders([{ ...header, col: 'l' }, decl]);
  assert.ok(!split.hidden.has(0));
});

test('lineKeyGaps: changed lines repeat the other side, only skipped lines start a hunk', () => {
  // Rows of GitHub's newer view below "@@ -20,27 +26,45 @@" of an interface whose method
  // declaration gained /// comments.
  const rows = [
    ['b:27-l:21-r:27', 'ctx', '  </Method>'],
    ['b:28-l:22-r:28', 'ctx', '  <Method Name="TaraAsync" Id="{22222222-2222-2222-2222-222222222222}">'],
    ['b:23-l:23-r:28', 'del', '    <Declaration><![CDATA[METHOD TaraAsync'],
    ['b:29-l:23-r:29', 'add', '    <Declaration><![CDATA[/// Tares the scale'],
    ['b:30-l:23-r:30', 'add', 'METHOD TaraAsync'],
    ['b:31-l:24-r:31', 'ctx', 'VAR_INPUT'],
  ];
  const gap = core.lineKeyGaps();
  assert.deepEqual(rows.map(([key]) => gap(key)), [false, false, false, false, false, false]);

  // The header folds onto the deleted declaration, as the adapter feeds it to foldHeaders.
  const gap2 = core.lineKeyGaps();
  let sOld = core.newState();
  let sNew = core.newState();
  const entries = [{ reset: true }];
  for (const [key, kind, text] of rows) {
    if (gap2(key)) entries.push({ reset: true });
    const res = core.classifyLine(text, kind === 'del' ? sOld : sNew);
    if (kind === 'ctx') sOld = core.cloneState(sNew);
    entries.push({ res, col: 'u' });
  }
  const { hidden, heads } = core.foldHeaders(entries);
  assert.ok(hidden.has(2) && heads.has(3), 'the header gives way to the deleted declaration');

  // Lines left out between two hunks, and a new file without old line numbers.
  const jump = core.lineKeyGaps();
  assert.deepEqual(['b:28-l:22-r:28', 'b:46-l:40-r:46'].map(jump), [false, true]);
  const added = core.lineKeyGaps();
  assert.deepEqual(['b:5-l:null-r:5', 'b:6-l:null-r:6', '', null].map(added), [false, false, false, false]);
});

test('parser: sections, labels and line numbers', () => {
  const model = core.parseTwinCAT(SAMPLE);
  assert.equal(model.label, 'FUNCTION_BLOCK');
  assert.equal(model.name, 'FB_Sample');
  assert.deepEqual(model.sections.map((s) => `${s.label} ${s.name}`), [
    'FUNCTION_BLOCK FB_Sample',
    'METHOD Process',
    'PROPERTY Count',
    'GET Count.Get',
    'ACTION Reset',
    'TRANSITION Done',
  ]);
  const [main, method, prop, get] = model.sections;
  assert.equal(main.meta, 'EXTENDS FB_Base IMPLEMENTS I_Sample');
  assert.equal(method.meta, 'PRIVATE : BOOL');
  assert.equal(prop.meta, 'PUBLIC : UDINT');
  assert.equal(get.decl, null, 'empty accessor declarations are left out');
  assert.equal(get.depth, 1);

  // Every block's first line points at the file line that holds it.
  for (const s of model.sections) {
    for (const block of [s.decl, s.impl]) {
      if (!block || !block.text) continue;
      const first = block.text.split(/\r?\n/)[0];
      assert.ok(SAMPLE_LINES[block.line - 1].includes(first), `${s.name}: line ${block.line}`);
    }
  }
});

test('parser: other object kinds', () => {
  const wrap = (inner) => `<?xml version="1.0" encoding="utf-8"?>\n<TcPlcObject Version="1.1.0.1">\n${inner}\n</TcPlcObject>`;
  const enumType = core.parseTwinCAT(wrap('<DUT Name="E_Mode" Id="{x}"><Declaration><![CDATA[TYPE E_Mode :\n(\n  Off := 0,\n  On\n) DINT;\nEND_TYPE]]></Declaration></DUT>'));
  assert.equal(enumType.label, 'ENUM');
  const struct = core.parseTwinCAT(wrap('<DUT Name="ST_X" Id="{x}"><Declaration><![CDATA[TYPE ST_X :\nSTRUCT\n  a : INT;\nEND_STRUCT\nEND_TYPE]]></Declaration></DUT>'));
  assert.equal(struct.label, 'STRUCT');
  const gvl = core.parseTwinCAT(wrap('<GVL Name="GVL_Main" Id="{x}"><Declaration><![CDATA[VAR_GLOBAL\n  x : INT;\nEND_VAR]]></Declaration></GVL>'));
  assert.equal(gvl.label, 'GVL');
  const itf = core.parseTwinCAT(wrap('<Itf Name="I_Run" Id="{x}"><Declaration><![CDATA[INTERFACE I_Run EXTENDS __SYSTEM.IQueryInterface]]></Declaration>' +
    '<Method Name="Run" Id="{y}"><Declaration><![CDATA[METHOD Run : BOOL]]></Declaration></Method></Itf>'));
  assert.equal(itf.label, 'INTERFACE');
  assert.deepEqual(itf.sections.map((s) => s.name), ['I_Run', 'Run']);
  assert.equal(core.parseTwinCAT('<Project/>'), null);
});

test('parser: graphical implementations are kept as XML', () => {
  const src = '<TcPlcObject><POU Name="MAIN" Id="{x}"><Declaration><![CDATA[PROGRAM MAIN]]></Declaration>' +
    '<Implementation><SFC><XmlArchive><Data/></XmlArchive></SFC></Implementation></POU></TcPlcObject>';
  const main = core.parseTwinCAT(src).sections[0];
  assert.equal(main.impl.lang, 'SFC');
  assert.equal(main.impl.raw, '<SFC><XmlArchive><Data/></XmlArchive></SFC>');
});

test('parser: code split over two CDATA sections is joined', () => {
  const src = '<TcPlcObject><POU Name="P" Id="{x}"><Declaration><![CDATA[PROGRAM P]]></Declaration>' +
    "<Implementation><ST><![CDATA[s := ']]]]><![CDATA[>';]]></ST></Implementation></POU></TcPlcObject>";
  assert.equal(core.parseTwinCAT(src).sections[0].impl.text, "s := ']]>';");
});
