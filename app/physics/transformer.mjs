// Two-winding transformer, exact equivalent circuit:
//   V1 = (R1 + jωLl1)·I1 + E1      E1 = Zm·(I1 + I2/a),  Zm = Rc ∥ jωLm
//   V2 = (R2 + jωLl2)·I2 + E1/a    a = N1/N2
// Both currents flow into the dotted terminals. At DC the flux is constant, so
// E1 = 0 and each winding is only its copper resistance.
/** 2×2 impedance matrix [Z11, Z12 = Z21, Z22], each as [re, im]. */
export function transformerImpedance(t,omega){
  const {ratio:a,r1,r2,leak1,leak2,core,magnetizing}=t;
  const xm=omega*magnetizing,d=core*core+xm*xm;
  const zm=omega?[core*xm*xm/d,core*core*xm/d]:[0,0];
  return [[r1+zm[0],omega*leak1+zm[1]],[zm[0]/a,zm[1]/a],[r2+zm[0]/(a*a),omega*leak2+zm[1]/(a*a)]];
}
