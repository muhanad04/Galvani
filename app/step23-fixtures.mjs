// These are regular saved boards: no hidden readings or fixture-specific physics.
const part=(id,type,x,y,params={})=>({id,type,x,y,params,rotation:0});
const jack=address=>{const [id,pin]=address.split('.');return {id,pin};};
const fixture=(short,title,description,build)=>({
  id:'step23-'+short,title,label:title,description,
  make(){
    const {components,pairs}=build();
    return {name:title,mode:'dc',frequency:50,power:false,
      components:[part('V1','dc-source',240,320,{voltage:10}),...components,part('OSC1','scope',535,430),part('GND1','ground',805,542)],
      wires:[...pairs,['V1.n','GND1.g'],['OSC1.a-','GND1.g'],['OSC1.b-','GND1.g'],['OSC1.a+','V1.p']].map(([a,b],i)=>({id:'W'+(i+1),from:jack(a),to:jack(b)}))};
  },
});
export const STEP_BOARDS=Object.freeze([
  fixture('rc','RC step · capacitor charging','Power on, open Step response, and compare the capacitor trace with the 10 V input. Start with 5 ms.',()=>({
    components:[part('R1','resistor',494,200,{resistance:1000}),part('C1','capacitor',773,275,{capacitance:1e-6})],
    pairs:[['V1.p','R1.a'],['R1.b','C1.a'],['C1.b','GND1.g'],['C1.a','OSC1.b+']],
  })),
  fixture('rl','RL step · current buildup','Power on and open Step response. Scope B spans the 100 Ω resistor, so 1 V means 10 mA.',()=>({
    components:[part('L1','inductor',494,200,{inductance:.1}),part('R1','resistor',773,275,{resistance:100})],
    pairs:[['V1.p','L1.a'],['L1.b','R1.a'],['R1.b','GND1.g'],['R1.a','OSC1.b+']],
  })),
  fixture('rlc','RLC step · damped ringing','Power on and open Step response. Change the series resistor and compare the overshoot; start with 2 ms.',()=>({
    components:[part('R1','resistor',488,200,{resistance:100}),part('L1','inductor',720,200,{inductance:.01}),part('C1','capacitor',894,410,{capacitance:1e-6})],
    pairs:[['V1.p','R1.a'],['R1.b','L1.a'],['L1.b','C1.a'],['C1.b','GND1.g'],['C1.a','OSC1.b+']],
  })),
]);
