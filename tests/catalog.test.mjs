import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,CATEGORIES} from '../app/catalog.mjs';
import {matchesEquipment} from '../app/palette.mjs';

test('catalog and default values agree with dynamic inspector field definitions',()=>{
  assert.equal(Object.keys(CATALOG).length,15);
  for(const item of Object.values(CATALOG)){
    assert.ok(CATEGORIES.includes(item.category));assert.ok(Object.isFrozen(item.defaults));
    assert.ok(item.width>0 && item.height>0);
    assert.equal(new Set(item.pins.map(x=>x.id)).size,item.pins.length);
    assert.deepEqual([...Object.keys(item.defaults)].sort(),item.fields.map(f=>f.key).sort());
    for(const f of item.fields){
      const si=item.defaults[f.key];
      if(f.type==='boolean'){assert.equal(typeof si,'boolean');continue;}
      const display=si/f.scale;assert.ok(Number.isFinite(display));
      assert.ok(display>=(f.min??-Infinity)&&display<=(f.max??Infinity));
    }
  }
  assert.deepEqual(CATALOG.scope.pins.map(p=>p.id),['a+','a-','b+','b-']);
  assert.deepEqual(CATALOG.wattmeter.pins.map(p=>p.id),['i+','i-','v+','v-']);
  assert.equal(CATALOG.capacitor.defaults.capacitance/CATALOG.capacitor.fields[0].scale,1);
  assert.equal(CATALOG.inductor.defaults.inductance/CATALOG.inductor.fields[0].scale,100);
  assert.deepEqual(CATALOG['load-bank'].defaults,{s1:false,s2:false,s3:false});
});

test('palette supports symbols, measurement names, categories, and split terms',()=>{
  for(const [keyword,type] of [['Ω','resistor'],['µF','capacitor'],['mH','inductor'],['osc','scope'],['gnd','ground'],['direct voltage','dc-source'],['RMS','ac-source'],['Series','ammeter'],['instruments','voltmeter'],['','switch']]){
    assert.equal(matchesEquipment(type,keyword),true,`${keyword} should find ${type}`);
  }
  assert.equal(matchesEquipment('ammeter','capacitor'),false);
  assert.equal(matchesEquipment('constructor',''),false);
  assert.equal(matchesEquipment('toString',''),false);
  assert.equal(matchesEquipment('resistor','<!!>'),false);
});
