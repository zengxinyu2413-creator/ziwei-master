import { astro } from 'iztro';
// 2020 闰四月：初一=5/23, 十五=6/6。split 应当在 6/7 切换到五月
const mo=(d:string)=>{const c=astro.bySolar(d,6,'男',true,'zh-CN');return c.lunarDate};
console.log('公历 -> iztro 农历读数');
for(const d of ['2020-05-24','2020-05-30','2020-06-05','2020-06-07','2020-06-10']) console.log(' ',d, mo(d));
