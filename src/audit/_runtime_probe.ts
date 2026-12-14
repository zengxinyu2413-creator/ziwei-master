import { generateChart } from '../../vendor/renhuai-lib/ziwei/algorithm';
const B=['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
const outline=(c:any)=>c.palaces.flatMap((p:any)=>p.stars.filter((s:any)=>s.type==='major'||['火星','铃星','天马','地空','地劫'].includes(s.name)).map((s:any)=>`${p.name}/${s.name}${s.brightnessRaw?'['+s.brightnessRaw+']':''}`)).join(' ');

console.log('=== 大限四化 vs 本命四化（是否同一口径）===');
const c=generateChart({year:1990,month:5,day:15,hour:6,gender:'male'});
console.log('  本命盘四化:', c.palaces.flatMap((p:any)=>p.stars.filter((s:any)=>s.siHua).map((s:any)=>`${s.name}化${s.siHua}`)).join(' '));
console.log('  daxian[0] keys:', Object.keys((c as any).daxian?.[0]??{}).join(','));
const d0=(c as any).daxian?.[0];
if(d0) console.log('  daxian[0] 四化字段:', JSON.stringify({stem:d0.stem, siHua:d0.siHua}));

console.log('\n=== 火铃天马地空（2000-06-15 午时）===');
console.log('  '+outline(c));

console.log('\n=== 闰月处理（2020 闰四月）===');
for (const [m,d,label] of [[5,10,'闰四月初（前半月）'],[5,25,'闰四月后半']] as any) {
  const cc=generateChart({year:2020,month:m,day:d,hour:6,gender:'male'},{leapMonth:'split'});
  const mz=(cc as any).lunarDate ?? (cc as any).birthInfo;
  console.log(`  ${label} ${m}-${d}: 命宫=${B[cc.palaces.find((p:any)=>p.name==='命宫')!.branch]} ${JSON.stringify((cc as any).birthInfo?.lunarDate??'')}`);
}
// 对比 prev-month / next-month
for (const pol of ['split','prev-month','next-month','origin-month'] as any) {
  const cc=generateChart({year:2020,month:5,day:25,hour:6,gender:'male'},{leapMonth:pol});
  const mg=cc.palaces.find((p:any)=>p.name==='命宫')!;
  console.log(`  policy=${pol.padEnd(13)} 命宫支=${B[mg.branch]} 命宫星=${mg.stars.filter((s:any)=>s.type==='major').map((s:any)=>s.name).join('')}`);
}
