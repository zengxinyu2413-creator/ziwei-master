import { generateChart } from '../../vendor/renhuai-lib/ziwei/algorithm';
const B=['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
console.log('=== split 口径下，闰月前半月 vs 后半月是否产生不同盘 ===');
const a=generateChart({year:2020,month:5,day:10,hour:6,gender:'male'},{leapMonth:'split'});
const b=generateChart({year:2020,month:5,day:25,hour:6,gender:'male'},{leapMonth:'split'});
const sig=(c:any)=>c.palaces.map((p:any)=>p.stars.filter((s:any)=>s.type==='major').map((s:any)=>s.name).join(',')).join('|');
console.log('  5/10(闰四月初一前) sig:', sig(a).slice(0,60));
console.log('  5/25(闰四月十三后) sig:', sig(b).slice(0,60));
console.log('  两盘相同?', sig(a)===sig(b));
// 对照 next-month
const n=generateChart({year:2020,month:5,day:25,hour:6,gender:'male'},{leapMonth:'next-month'});
console.log('  next-month 5/25 sig:', sig(n).slice(0,60));
console.log('  split==next?', sig(b)===sig(n));

console.log('\n=== 闰月全月逐日 split 行为 ===');
for (const d of [1,5,10,15,16,20,25,29]) {
  const c=generateChart({year:2020,month:5,day:d,hour:6,gender:'male'},{leapMonth:'split'});
  const sig2=(cc:any)=>cc.palaces.map((p:any)=>p.stars.filter((s:any)=>s.type==='major').map((s:any)=>s.name).join(',')).join('|');
  const mgg=c.palaces.find((p:any)=>p.name==='命宫')!;
  console.log(`  公历5/${d} 农历=${(c as any).birthInfo?.lunarDate??(c as any).lunarInfo?.lunarMonth+'/'+(c as any).lunarInfo?.lunarDay} 命宫支=${B[mgg.branch]} ${mgg.stars.filter((s:any)=>s.type==='major').map((s:any)=>s.name).join('')}`);
}
