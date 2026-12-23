import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GALVANI_BUILD,GALVANI_VERSION} from '../app/version.mjs';
import {readingProducer} from '../app/notebook26-data.mjs';
import {renderFile,parseFile,makeEmpty} from '../app/model.mjs';

test('the visible version and new measurement provenance match the release manifest',()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
  assert.equal(GALVANI_BUILD,JSON.parse(read('../package.json')).version);
  assert.ok(read('../app/index.html').includes('class="gs-version">'+GALVANI_VERSION+'</span>'));
  assert.equal(readingProducer({solution:{convention:'signed-dc'}}).build,GALVANI_BUILD);
});

test('product keeps the version-2 bench file and de-energizes it on open',()=>{
  const s={...makeEmpty(),power:true};
  const b=renderFile(s);
  assert.equal(JSON.parse(b).version,2);
  assert.equal(parseFile(b).power,false);
});
