import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutSchematic} from '../app/schematic25-layout.mjs';
import {printSheets} from '../app/schematic25-print.mjs';
import {FIXTURES} from '../app/fixtures.mjs';
import {drawingFileStem} from '../app/drawing25-ui.mjs';
test('a short circuit prints once with unchanged geometry',()=>{
  const d=layoutSchematic(FIXTURES[0].make());assert.deepEqual(printSheets(d),[d]);
});
test('long named-net layouts paginate at complete module rows and repeat stable labels',()=>{
  const board={name:'Archive Ω',components:Array.from({length:64},(_,i)=>({id:'R'+(i+1),type:'resistor',params:{resistance:(i+1)*100}})),wires:[],mode:'dc'};
  // Give two nonadjacent terminal diagrams a shared physical connection across pages.
  board.wires.push({id:'W1',from:{id:'R1',pin:'a'},to:{id:'R64',pin:'b'}});
  const d=layoutSchematic(board),pages=printSheets(d);
  assert.equal(d.layout,'net-labels'); assert.equal(pages.length,6);
  const ids=[];for(const [index,p] of pages.entries()){
    assert.ok(p.height>0&&p.height<1150);
    assert.ok(p.items.some(i=>i.kind==='text'&&i.text==='Circuit drawing ('+(index+1)+' of '+pages.length+')'));
    const pageIDs=p.items.filter(i=>i.kind==='text'&&/^R\d+$/.test(i.text)).map(i=>i.text);
    assert.ok(pageIDs.length>0&&pageIDs.length<=12);ids.push(...pageIDs);
  }
  assert.equal(new Set(ids).size,64);assert.equal(ids.length,64);
  assert.ok(pages[0].items.some(i=>i.kind==='text'&&i.text==='N01'));assert.ok(pages.at(-1).items.some(i=>i.kind==='text'&&i.text==='N01'));
});
test('download filenames remain recognizable and cannot be a directory or device name',()=>{
  assert.equal(drawingFileStem('../RC: Ω/1µF'), 'Galvani-RC-Ω-1µF');assert.equal(drawingFileStem('CON'),'Galvani-CON');assert.equal(drawingFileStem(' / '),'Galvani-Circuit');
});
