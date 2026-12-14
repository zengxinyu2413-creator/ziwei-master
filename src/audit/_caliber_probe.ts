import { generateChart } from '../../vendor/renhuai-lib/ziwei/algorithm';
import { SI_HUA_TABLE } from '../../vendor/renhuai-lib/ziwei/constants';
import { schoolStarBrightness, getSchoolBrightnessTable } from '../../vendor/renhuai-lib/ziwei/school-data';

const STEM=['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
console.log('=== 1. 十天干四化（SI_HUA_TABLE 实际值）===');
for (let i=0;i<10;i++) console.log(`  ${STEM[i]}: ${SI_HUA_TABLE[i].join(' ')}`);

console.log('\n=== 2. 盘上实际四化（generateChart 输出，非查表）===');
// 戊午年 1978 / 庚午年 1990 / 壬戌年 1982
for (const y of [1978,1990,1982]) {
  const c = generateChart({year:y,month:6,day:15,hour:6,gender:'male'});
  const sh = c.palaces.flatMap((p:any)=>p.stars.filter((s:any)=>s.siHua).map((s:any)=>`${s.name}化${s.siHua}`));
  console.log(`  ${y}(${STEM[((y-4)%10+10)%10]}): ${sh.join(' ')}`);
}

console.log('\n=== 3. 亮度：default 与 QS 是否为同一张表 ===');
let same=true, diff:any[]=[];
for (let b=0;b<12;b++) for (const star of ['紫微','天机','太阳','武曲','天同','廉贞','天府','太阴','贪狼','巨门','天相','天梁','七杀','破军']) {
  const d=schoolStarBrightness(star,b,'QS'), q=schoolStarBrightness(star,b,'QS'), z=schoolStarBrightness(star,b,'ZZ');
  if (d!==q) { same=false; diff.push(`${star}@${b}: default=${d} QS=${q}`); }
}
console.log(`  default === QS ? ${same}`); if(diff.length) console.log('  差异:',diff.slice(0,5));
console.log('  抽样 紫微@子(0):', 'default=',schoolStarBrightness('紫微',0,'QS'),'QS=',schoolStarBrightness('紫微',0,'QS'),'ZZ=',schoolStarBrightness('紫微',0,'ZZ'));
console.log('  抽样 太阳@午(6):', 'default=',schoolStarBrightness('太阳',6,'QS'),'QS=',schoolStarBrightness('太阳',6,'QS'),'ZZ=',schoolStarBrightness('太阳',6,'ZZ'));
console.log('  四流派表存在:', ['QS','XD1','ZZ','XD2'].map(k=>k+'='+getSchoolBrightnessTable(k as any).length).join(' '));

console.log('\n=== 4. 盘上实际亮度字段（star.brightness 来源）===');
const c2 = generateChart({year:1990,month:5,day:15,hour:6,gender:'male'});
const majors = c2.palaces.flatMap((p:any)=>p.stars.filter((s:any)=>s.type==='major').map((s:any)=>`${p.name}/${s.name}=${s.brightness}`));
console.log('  '+majors.join(' '));
