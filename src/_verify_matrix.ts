import { astro } from 'iztro';
import { buildChartFacts } from './facts/build_facts';
const B=['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
const cases=[
 ['普通盘男',1990,5,15,6,'male'],['普通盘女',1990,5,15,6,'female'],
 ['子时男',1984,2,2,0,'male'],['亥时女',1984,2,2,11,'female'],
 ['庚干',1990,1,1,4,'male'],['壬年',1992,8,8,8,'male'],
 ['戊年',1988,3,3,2,'female'],['闰月95',1995,9,25,5,'male'],
 ['1900',1900,1,1,0,'male'],['2049',2049,12,31,10,'female'],
] as const;
let pass=0,fail=0;
for(const [label,y,m,d,h,g] of cases){
  try{
    // h 为时辰支索引；转钟表小时（子=0点，其余取区间中点），不传经度以免掺入真太阳时变量
    const clockHour = h===0?0:h*2;
    const f=buildChartFacts({year:y,month:m,day:d,clockHour,clockMinute:0,gender:g});
    const ti = h===0?0:h+1;
    const z=astro.bySolar(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`, ti, g==='male'?'男':'女', true,'zh-CN');
    const zm=z.palaces.find((p:any)=>p.name==='命宫');
    const zmIdx=B.indexOf(zm?.earthlyBranch);
    const ok = zmIdx===f.mingGongBranch && z.fiveElementsClass===f.wuxingJu;
    ok?pass++:fail++;
    console.log(`${ok?'PASS':'FAIL'} ${label.padEnd(8)} A=${B[f.mingGongBranch]}/${f.wuxingJu} iztro=${zm?.earthlyBranch}/${z.fiveElementsClass} 农历${f.lunar.month}-${f.lunar.day}${f.lunar.isLeapMonth?'闰':''}`);
  }catch(e:any){fail++;console.log(`ERR  ${label} ${e.message.slice(0,80)}`);}
}
console.log(`\nPASS=${pass} FAIL=${fail} / ${cases.length}`);
