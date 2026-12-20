import "dotenv/config";
import { supportProblems, type MapSpec } from "../server/mindmaps/map.js";
const spec: MapSpec = {
  title: "t", center: "c",
  branches: [
    { heading: "الديجوكسين في الرجفان", body: "الـ Digoxin بيقلل التوصيل في العقدة الأذينية البطينية فبيحمي البطين من السرعة.", excerpt: "Digoxin does not correct them but it protects the ventricles from the rapid atrial impulses by decreasing the conduction in A-V node.", page: 2 },
    { heading: "الديجوكسين والوفيات", body: "الـ Digoxin بيقلل الوفيات في فشل القلب.", excerpt: "Digoxin does not correct them but it protects the ventricles from the rapid atrial impulses by decreasing the conduction in A-V node.", page: 2 },
  ],
};
const result = await supportProblems(spec);
console.log(JSON.stringify(result, null, 1));
