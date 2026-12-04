/**
 * The script API's documentation is what a code editor shows on hover, in completion details and in parameter hints.
 * Checked here, over every global of a script, the members of the namespaces and the methods of a series: each
 * function has a description, each parameter a line, and each example is a script that type-checks without errors.
 */
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import ts from 'typescript';

const ROOT = resolve(__dirname, '../..');
const INDEX = resolve(ROOT, 'src/script/index.ts');
const GLOBALS_FILE = resolve(ROOT, 'src/script/globals.ts');

/** The options of the tsconfig given in globals.ts. */
const OPTIONS: ts.CompilerOptions = {
  allowJs: true,
  checkJs: true,
  noEmit: true,
  strict: true,
  noImplicitAny: false,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  moduleDetection: ts.ModuleDetectionKind.Force,
  lib: ['lib.es2022.d.ts'],
  types: ['node'],
  skipLibCheck: true,
};

type Entry = {
  name: string;
  described: boolean;
  /** Call signatures without a description (the hover of a call shows the signature's) */
  bareSignatures: number;
  host: boolean;
  params: string[];
  documented: string[];
  examples: string[];
};

/**
 * The declaration files of the package, as published: an editor reads these, and a type it prints in full (an object
 * built with a spread, say) loses the documentation of its members.
 */
function emitDeclarations(out: string): void {
  const program = ts.createProgram([INDEX], {
    ...OPTIONS,
    allowJs: false,
    checkJs: false,
    noEmit: false,
    declaration: true,
    emitDeclarationOnly: true,
    rootDir: resolve(ROOT, 'src'),
    outDir: out,
  });
  program.emit();
}

/** The documented API as the editor sees it: the exports of the script entry, one level of members, Series methods. */
function collect(dir: string): Entry[] {
  const INDEX = join(dir, 'script/index.d.ts');
  const program = ts.createProgram([INDEX], OPTIONS);
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(INDEX)!;
  const module = checker.getSymbolAtLocation(source)!;
  const entries: Entry[] = [];
  const text = (parts: ts.SymbolDisplayPart[] | undefined) => ts.displayPartsToString(parts).trim();

  function add(name: string, symbol: ts.Symbol): ts.Type {
    const type = checker.getTypeOfSymbolAtLocation(symbol, source);
    const signature = type.getCallSignatures()[0];
    const tags = [...symbol.getJsDocTags(checker), ...(signature?.getJsDocTags() ?? [])];
    const params = signature?.getParameters() ?? [];
    const description =
      text(symbol.getDocumentationComment(checker)) ||
      (signature ? text(signature.getDocumentationComment(checker)) : '');
    entries.push({
      name,
      described: !!description,
      bareSignatures: type
        .getCallSignatures()
        .filter(sig => !text(sig.getDocumentationComment(checker))).length,
      host: description.startsWith('Host-side'),
      params: params.map(p => p.name),
      documented: params.filter(p => text(p.getDocumentationComment(checker))).map(p => p.name),
      examples: tags.filter(t => t.name === 'example').map(t => text(t.text)),
    });
    return type;
  }

  const skip = new Set([
    'prototype',
    'length',
    'name',
    'caller',
    'arguments',
    'apply',
    'call',
    'bind',
    'toString',
  ]);
  const seriesFile = resolve(dir, 'runtime/series.d.ts');
  /** A member the editor offers and documents here: not private, not a built-in's (an array's or a number's methods),
   *  not a symbol-keyed one; a Series' methods only through `close`. */
  const ownMember = (member: ts.Symbol, seriesToo = false) =>
    !member.name.startsWith('__@') &&
    !skip.has(member.name) &&
    (member.declarations ?? []).every(d => {
      const file = resolve(d.getSourceFile().fileName);
      return (
        !program.isSourceFileDefaultLibrary(d.getSourceFile()) &&
        !file.includes('node_modules') &&
        (seriesToo || file !== seriesFile) &&
        !(
          ts.getCombinedModifierFlags(d as ts.Declaration) &
          (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)
        )
      );
    });
  for (const symbol of checker.getExportsOfModule(module)) {
    if (!(symbol.flags & ts.SymbolFlags.Value) && !(symbol.flags & ts.SymbolFlags.Alias)) continue;
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    if (!(target.flags & ts.SymbolFlags.Value) || symbol.name === 'executeScript') continue;
    const type = add(symbol.name, target);
    if (symbol.name === 'close') {
      for (const member of type.getProperties())
        if (!member.name.startsWith('_') && ownMember(member, true))
          add(`Series.${member.name}`, member);
      continue;
    }
    // Series globals: their methods are checked once, through `close`.
    if (checker.typeToString(type) === 'Series') continue;
    if (symbol.flags & ts.SymbolFlags.Class) continue;
    for (const member of type.getProperties())
      if (ownMember(member)) add(`${symbol.name}.${member.name}`, member);
  }
  return entries;
}

/** Type-checks script sources (file name -> source); returns "file:line TScode message" for each error in a script. */
function check(scripts: Record<string, string>): string[] {
  const host = ts.createCompilerHost(OPTIONS);
  const virtual = new Map(Object.entries(scripts).map(([name, source]) => [resolve(name), source]));
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, onError, create) => {
    const source = virtual.get(resolve(name));
    return source !== undefined
      ? ts.createSourceFile(name, source, version, true)
      : getSourceFile(name, version, onError, create);
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = name => virtual.has(resolve(name)) || fileExists(name);
  const program = ts.createProgram([GLOBALS_FILE, ...virtual.keys()], OPTIONS, host);
  return ts
    .getPreEmitDiagnostics(program)
    .filter(d => d.file && virtual.has(resolve(d.file.fileName)))
    .map(d => {
      const line = d.file!.getLineAndCharacterOfPosition(d.start!).line + 1;
      return `${d.file!.fileName.split(/[\\/]/).pop()}:${line} TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
    });
}

const DECLARATIONS = mkdtempSync(join(tmpdir(), 'oakscript-declarations-'));
emitDeclarations(DECLARATIONS);
const entries = collect(DECLARATIONS);
afterAll(() => rmSync(DECLARATIONS, { recursive: true, force: true }));

describe('script API documentation', () => {
  it('describes every function and value', () => {
    expect(entries.filter(e => !e.described).map(e => e.name)).toEqual([]);
  });

  it('describes every call signature of a global (the hover of a call shows its signature, a member falls back to its own doc)', () => {
    expect(entries.filter(e => e.bareSignatures && !e.name.includes('.')).map(e => e.name)).toEqual(
      []
    );
  });

  it('documents every parameter', () => {
    const missing = entries.flatMap(e =>
      e.params.filter(p => !e.documented.includes(p)).map(p => `${e.name}(${p})`)
    );
    expect(missing).toEqual([]);
  });

  it('gives an example of every function', () => {
    // A host-side function (called by the program that runs scripts) has no script example.
    expect(
      entries
        .filter(
          e => e.params.length && !e.examples.length && !e.host && !e.name.startsWith('Series.')
        )
        .map(e => e.name)
    ).toEqual([]);
  });

  it("writes examples as scripts that check without errors (a host-side example is the host program's code)", () => {
    const scripts: Record<string, string> = {};
    for (const e of entries.filter(x => !x.host)) {
      e.examples.forEach((example, i) => {
        const code = example.match(/```(?:js|javascript|ts|typescript)?\r?\n([\s\S]*?)```/);
        scripts[`${e.name.replace(/\W/g, '_')}_${i}.js`] = code ? code[1] : example;
      });
    }
    expect(Object.keys(scripts).length).toBeGreaterThan(100);
    expect(check(scripts)).toEqual([]);
  });
});
