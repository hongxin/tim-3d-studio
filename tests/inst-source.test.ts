import test from 'node:test';
import assert from 'node:assert/strict';
import { rewriteInstGroupCalls } from '../src/core/sculta/inst-source.js';

test('inst source rewrite: replaces or inserts group arguments for a source group', () => {
  const named = 'tile=box(10,10,2)\ninst(tile, at=[(0,0,0)], name="tile", group="old")';
  const renamed = rewriteInstGroupCalls(named, 'old', 'new/roof');
  assert.equal(renamed.rewrittenCount, 1);
  assert.equal(renamed.code, 'tile=box(10,10,2)\ninst(tile, at=[(0,0,0)], name="tile", group="new/roof")');

  const missing = 'inst(tile, at=[(0,0,0)], name="tile")';
  assert.equal(
    rewriteInstGroupCalls(missing, '', 'new/roof').code,
    'inst(tile, at=[(0,0,0)], name="tile", group="new/roof")',
  );

  const toRoot = 'inst(tile, at=[(0,0,0)], name="tile", group="old")';
  assert.equal(
    rewriteInstGroupCalls(toRoot, 'old', '').code,
    'inst(tile, at=[(0,0,0)], name="tile", group="")',
  );

  const trailingComma = 'inst(tile,\n  at=[(0,0,0)],\n  name="tile",\n)';
  assert.equal(
    rewriteInstGroupCalls(trailingComma, '', 'new/roof').code,
    'inst(tile,\n  at=[(0,0,0)],\n  name="tile",\ngroup="new/roof",)',
  );
});

test('inst source rewrite: ignores strings and comments and leaves non-literal groups alone', () => {
  const code = `# inst(tile, at=[(0,0,0)], name="tile", group="old")
label = "inst(tile, at=[(0,0,0)], name='tile', group='old')"
inst(tile, at=[(0,0,0), (20,0,0)], name="tile", group="old")  # inst(tile, group="old")
inst(tile, at=[(0,30,0)], name="tile", group=("old" + "/roof"))
inst(other, at=[(0,60,0)], name="other", group="keep")`;
  const result = rewriteInstGroupCalls(code, 'old', 'new/roof');
  assert.equal(result.rewrittenCount, 1);
  assert.match(result.code, /name="tile", group="new\/roof"\)  # inst\(tile, group="old"\)/);
  assert.match(result.code, /inst\(tile, at=\[\(0,30,0\)\], name="tile", group=\("old" \+ "\/roof"\)\)/);
  assert.match(result.code, /inst\(other, at=\[\(0,60,0\)\], name="other", group="keep"\)/);
});

test('inst source rewrite: handles root instances and only the exact source group', () => {
  const code = `inst(a, at=[(0,0,0)], name="a")
inst(b, at=[(0,0,0)], name="b", group="")
inst(c, at=[(0,0,0)], name="c", group="other")
inst(d, at=[(0,0,0)], name="d", group='root')`;
  const result = rewriteInstGroupCalls(code, '', 'g');
  assert.equal(result.rewrittenCount, 2);
  assert.match(result.code, /inst\(a, at=\[\(0,0,0\)\], name="a", group="g"\)/);
  assert.match(result.code, /inst\(b, at=\[\(0,0,0\)\], name="b", group="g"\)/);
  assert.match(result.code, /inst\(c, at=\[\(0,0,0\)\], name="c", group="other"\)/);
  assert.match(result.code, /inst\(d, at=\[\(0,0,0\)\], name="d", group='root'\)/);
  assert.equal(rewriteInstGroupCalls(code, 'unused', 'g').rewrittenCount, 0);
  assert.equal(rewriteInstGroupCalls(code, 'g', 'g').rewrittenCount, 0);
});
