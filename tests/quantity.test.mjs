import test from 'node:test';
import assert from 'node:assert/strict';
import {readQuantity} from '../app/quantity.mjs';

const ohm={unit:'Ω',scale:1},uF={unit:'µF',scale:1e-6},mH={unit:'mH',scale:1e-3},volt={unit:'V'},MOhm={unit:'MΩ',scale:1e6};

test('a bare number is already in the unit the field shows',()=>{
  for(const [text,value] of [['1000',1000],[' -5 ',-5],['.5',.5],['1.5e3',1500],['+2.',2],['−12',-12]])assert.equal(readQuantity(text,ohm),value,text);
  assert.equal(readQuantity('0.1',uF),.1);
});
test('a prefix or unit is absolute and converts into the field unit',()=>{
  for(const [text,field,value] of [['4.7k',ohm,4700],['4k7',ohm,4700],['4R7',ohm,4.7],['1M',ohm,1e6],['1m',ohm,1e-3],['2.2 kΩ',ohm,2200],['10 ohms',ohm,10],
    ['220n',uF,.22],['220 nF',uF,.22],['1µ',uF,1],['1uF',uF,1],['1F',uF,1e6],['10m',mH,10],['0.5 H',mH,500],['500k',MOhm,.5],['1.5kV',volt,1500]])
    assert.equal(readQuantity(text,field),value,text);
});
test('text that is not a quantity for this field is refused, never guessed',()=>{
  for(const [text,field] of [['',ohm],['abc',ohm],['4.7x',ohm],['5V',ohm],['10 mH',uF],['4R7',volt],['1,000',ohm],['1k k',ohm],['Infinity',ohm],['30k',{unit:'°'}],['1e999k',ohm]])
    assert.equal(readQuantity(text,field),null,text);
});
