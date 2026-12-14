import { astro } from 'iztro';
const sig=(c:any)=>c.palaces.map((p:any)=>p.majorStars.map((s:any)=>s.name).join(',')).join('|');
for (const fl of [true,false]) {
  console.log(`fixLeap=${fl}`);
  for (const d of ['2020-06-05','2020-06-08','2020-06-10']) {
    const c=astro.bySolar(d,6,'男',fl as any,'zh-CN');
    console.log('  ',d,'命宫=',c.palaces.find((p:any)=>p.name==='命宫')?.earthlyBranch, sig(c).slice(0,30));
  }
}
