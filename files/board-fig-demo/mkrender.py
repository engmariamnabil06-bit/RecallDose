import json, io
scene = json.load(open('src/scene.json'))
css = open('src/style.css').read()
html = """<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>__CSS__
html,body{margin:0;padding:0;background:#fff;font-family:"Tahoma","Segoe UI",Arial,sans-serif;}
#stage{width:390px;min-height:693px;padding:10px 12px;box-sizing:border-box;}
.bar{height:4px;border-radius:4px;background:#e7ecea;margin:12px 0 0;overflow:hidden}
.bar span{display:block;height:100%;background:#0e6f5c}
.gate h2{font-size:16px;line-height:1.5;color:#14332c;margin:14px 0 6px}
.gate .hint{font-size:12.5px;color:#6c6c66;margin:0 0 10px}
.opt{display:flex;gap:8px;align-items:flex-start;width:100%;text-align:right;background:#fff;border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:9px 11px;margin-bottom:8px;font:inherit;font-size:13.5px;color:#24352f}
.opt b{color:#0e6f5c}
.feedback{font-size:13px;padding:9px 11px;border-radius:10px;margin-top:6px}
.feedback.ok{background:#e6f4f0;color:#0e6f5c}
.board{min-height:330px;}
</style></head><body>
<div id="stage">
  <div class="board-wrap"><div class="board"><div class="board-inner" id="inner"></div></div>
  <div class="bar"><span id="bar"></span></div></div>
  <div id="gate"></div><div id="fb"></div>
</div>
<script>
const scene = __SCENE__;
const P1 = scene.phases[0].durationMs, TOTAL = P1 + scene.phases[1].durationMs;
const GATE = scene.gate, D = scene.diagram;
function typed(t, e){
  // direction marks are not characters the student reads: they must not slow the typing
  const n = e<=0 ? 0 : Math.floor(e/22);
  let out='', seen=0;
  for (const ch of t){ if (ch==='\u2066'||ch==='\u2069'){ out+=ch; continue; } if (seen>=n) break; out+=ch; seen++; }
  return out;
}
function diagramHtml(e){
  const on = t => e > t;
  let s = '<div class="diagram-wrap"><svg class="diagram" viewBox="'+D.viewBox+'"><defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 9 5 L 0 9" fill="none" stroke="#0e6f5c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>';
  D.edges.forEach(x => { s += '<g class="dg-edge '+(on(x.reveal)?'in':'')+'"><line x1="'+x.x1+'" y1="'+x.y1+'" x2="'+x.x2+'" y2="'+x.y2+'" marker-end="url(#ah)"/>'+(x.label?'<text class="dg-lbl" x="'+(x.x1+26)+'" y="'+((x.y1+x.y2)/2+4)+'" text-anchor="start">'+x.label+'</text>':'')+'</g>'; });
  D.nodes.forEach(n => { s += '<g class="dg-node '+(on(n.reveal)?'in':'')+'"><rect x="'+n.x+'" y="'+n.y+'" width="'+n.w+'" height="'+n.h+'" rx="9"/><text x="'+(n.x+n.w/2)+'" y="'+(n.y+n.h/2+5)+'" text-anchor="middle">'+n.label+'</text></g>'; });
  D.blocks.forEach(b => { s += '<g class="dg-block '+(on(b.reveal)?'in':'')+'"><line x1="'+(b.x-20)+'" y1="'+b.y+'" x2="'+(b.x+20)+'" y2="'+b.y+'"/><text x="'+(b.x+26)+'" y="'+(b.y+4)+'" text-anchor="start">'+b.label+'</text></g>'; });
  s += '</svg><div class="dg-cap">'+D.caption+'</div></div>';
  return s;
}
function stepHtml(step, e, vis){
  if(!vis) return '';
  const done = e > (step.text||'').length*22;
  const caret = '';  // a rendered video never shows a typing cursor: the text is already there
  if(step.kind==='title') return '<div class="step step-title '+(done?'done':'')+'"><div class="step-title"><span class="tx"><span class="t">'+typed(step.text,e)+caret+'</span></span>'+(step.note&&done?'<span class="note">'+step.note+'</span>':'')+'</div></div>';
  if(step.kind==='figure') return '<div class="step step-figure '+(done?'done':'')+'"><div class="figure-wrap">'+(step.line?'<div class="figure-line">'+step.line+'</div>':'')+'<img src="'+step.image+'" alt=""><div class="figure-cap">'+(step.caption||'')+'</div><div class="figure-src">'+(step.source||'')+'</div></div></div>';
  if(step.kind==='diagram') return '<div class="step step-diagram '+(done?'done':'')+'">'+diagramHtml(e)+'</div>';
  let ink='';
  if(step.draw==='arrow') ink='<svg class="ink arrow '+(done?'in':'')+'" viewBox="0 0 24 20"><path d="M21 3 C 16 9, 10 13, 5 16"/><path d="M11 18 L 5 16 L 9 10"/></svg>';
  if(step.draw==='underline') ink='<svg class="ink underline '+(done?'in':'')+'" viewBox="0 0 200 12" preserveAspectRatio="none"><path d="M3 8 C 45 3, 130 4, 197 7"/></svg>';
  if(step.draw==='box') ink='<span class="ink box '+(done?'in':'')+'"></span>';
  return '<div class="step step-line '+(done?'done':'')+'"><div class="step-line"><span class="tx"><span class="t">'+typed(step.text,e)+caret+'</span>'+ink+'</span></div></div>';
}
window.__render = function(t, answer){
  const showGate = t>=P1 && !answer;
  const idx = showGate?0:(t>=P1?1:0);
  const localT = idx===0? Math.min(t,P1-1) : t-P1;
  const steps = scene.phases[idx].steps;
  document.getElementById('inner').innerHTML = steps.map(s=>stepHtml(s, localT-s.start, localT>=s.start)).join('')
    + (idx===1 && !showGate ? '<div class="phase-badge">بعد الإجابة</div>' : '');
  document.getElementById('bar').style.width = Math.round(t/TOTAL*100)+'%';
  document.getElementById('gate').innerHTML = showGate ? ('<div class="gate"><h2>'+GATE.question+'</h2><p class="hint">'+GATE.hint+'</p>'+GATE.options.map(o=>'<button class="opt"><b>'+(o.id==='a'?'أ':o.id==='b'?'ب':'ج')+'</b><span>'+o.text+'</span></button>').join('')+'</div>') : '';
  document.getElementById('fb').innerHTML = answer ? ('<div class="feedback ok"><b>صح.</b> '+GATE.feedbackRight+'</div>') : '';
};
window.__render(1, null);
</script></body></html>"""
html = html.replace('__CSS__', css).replace('__SCENE__', json.dumps(scene, ensure_ascii=False))
open('render.html','w').write(html)
print('render.html', len(html))
