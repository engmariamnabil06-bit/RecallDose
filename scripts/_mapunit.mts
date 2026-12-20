import { excerptProblems, splitPages, type MapSpec } from "../server/mindmaps/map.js";
const material = `--- page 1 ---
Left systolic dysfunction secondary to coronary artery disease is the most common cause of heart failure.
Whereas digoxin does not improve survival, ACEIs, ARBs, beta blockers, and spironolactone have been proven beneficial in CHF.
--- page 2 ---
Digoxin does not correct them but it protects the ventricles from the rapid atrial impulses by decreasing the conduction in A-V node.`;
const pages = splitPages(material);
const base = (excerpt: string, page?: number, body = "الـ Digoxin مش بيحسن الوفيات، بس الـ ACEIs والـ ARBs والـ beta blockers والـ spironolactone أثبتوا فايدة."): MapSpec => ({
  title: "t", center: "c",
  branches: [{ heading: "مين بيقلل الوفيات؟", body, excerpt, page }],
});
const exact = base("Whereas digoxin does not improve survival, ACEIs, ARBs, beta blockers, and spironolactone have been proven beneficial in CHF.", 1);
const paraphrased = base("digoxin does not improve survival and ACEIs ARBs beta blockers spironolactone are beneficial in CHF", 1);
const invented = base("Sacubitril and ivabradine have been proven beneficial in CHF.", 1);
const wrongPage = base("Whereas digoxin does not improve survival, ACEIs, ARBs, beta blockers, and spironolactone have been proven beneficial in CHF.", 2);
console.log("exact:", JSON.stringify(excerptProblems(exact, pages)));
console.log("paraphrased quote:", JSON.stringify(excerptProblems(paraphrased, pages)));
console.log("invented:", JSON.stringify(excerptProblems(invented, pages)));
console.log("wrong page:", JSON.stringify(excerptProblems(wrongPage, pages)));
