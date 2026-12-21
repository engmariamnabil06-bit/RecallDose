import fs from 'node:fs';
const env = fs.readFileSync('/home/sandbox/rd/.env','utf8');
const key = (env.match(/GEMINI_API_KEY\s*=\s*"?([^"\n]+)"?/)||[])[1];
const lec = fs.readFileSync('/tmp/lec-cvs.txt','utf8');
const page5 = lec.split('--- page ')[5] || lec.slice(0,4000);
const prompt = `From this pharmacology lecture text, choose 3 drugs and return JSON only:
{"cards":[{"nameEn":"","nameAr":"","classEn":"","classAr":"","usesAr":["",""],"sideAr":["",""],"memoryAr":"","quote":""}]}
Rules: Arabic for everything except drug and class names (Latin). usesAr/sideAr: 2 short items each, max 9 words each, only what the text supports. memoryAr: a short Arabic mnemonic line, clearly a memory aid. quote: the verbatim English sentence from the text that supports the card.
TEXT:
${page5.slice(0,6000)}`;
const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${key}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json'}})});
const j:any = await r.json();
if(!r.ok){console.error('HTTP',r.status,JSON.stringify(j).slice(0,300));process.exit(1);}
const txt = j.candidates?.[0]?.content?.parts?.[0]?.text || '';
fs.writeFileSync('/downloads/drug-cards/src/cards.json', txt);
console.log('ok', txt.slice(0,200));
