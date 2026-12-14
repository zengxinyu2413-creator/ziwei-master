import { generateChart } from '../../vendor/renhuai-lib/ziwei/algorithm';
const B=['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
const sig=(c:any)=>c.palaces.filter((p:any)=>p.type==='major'!==undefined).map((p:any)=>p.stars.filter((s:any)=>s.type==='major').map((s:any)=>s.name).join(',')).join('|');
console.log('generateChart 全月逐日（2020 闰四月，初一=5/23, 十五=6/6, 十六=6/7）');
for (const d of ['2020-05-23','2020-05-24','2020-06-05','2020-06-06','2020-06-07','2020-06-08','2020-06-10','2020-06-20']) {
  const [y,m,dd]=d.split('-').map(Number);
  const c=generateChart({year:y,month:m,day:dd,hour:6,gender:'male'},{leapMonth:'split'});
  const mg=c.palaces.find((p:any)=>p.name==='命宫')!;
  console.log(`  ${d} 命宫支=${B[mg.branch]} 主星=${mg.stars.filter((s:any)=>s.type==='major').map((s:any)=>s.name).join('')}`);
}
