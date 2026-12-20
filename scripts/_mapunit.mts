import { mapIsGrounded } from "../server/mindmaps/map.js";
const lecture = "ACEIs, ARBs, beta blockers and spironolactone have been proven beneficial in CHF. Digoxin does not improve survival but improves symptoms.";
const good = { title: "t", center: "c", branches: [{ heading: "مين بيقلل الوفيات؟", body: "الـ ACEIs والـ ARBs والـ beta blockers والـ spironolactone أثبتوا فايدة في الـ CHF.", tags: ["CHF"] }] };
const invented = { title: "t", center: "c", branches: [{ heading: "مين بيقلل الوفيات؟", body: "الـ sacubitril والـ ivabradine أثبتوا فايدة في الـ CHF.", tags: ["CHF"] }] };
const offTopic = { title: "t", center: "c", branches: [{ heading: "التغذية", body: "الأكل الصحي فيه خضار وفواكه وماء كتير كل يوم عشان الجسم يبقى أحسن.", tags: [] }] };
console.log("grounded map:", JSON.stringify(mapIsGrounded(good as any, lecture)));
console.log("invented drug:", JSON.stringify(mapIsGrounded(invented as any, lecture)));
console.log("off topic:", JSON.stringify(mapIsGrounded(offTopic as any, lecture)));
