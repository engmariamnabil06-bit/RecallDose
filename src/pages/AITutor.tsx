import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Activity, ArrowLeft, Atom, BookMarked, BookOpen, Brain, ClipboardList, Languages, MessageSquareText, Pill, Send, Sparkles, Stethoscope, Target, WandSparkles, Microscope, FlaskConical, Dna, type LucideIcon } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import FormattedMessage from "../components/FormattedMessage";
import VoiceControls from "../components/VoiceControls";
import "./ai-tutor.css";

type Mode = "tutor" | "explain" | "mnemonic" | "anatomy" | "pharmacology" | "simplify" | "quiz" | "flashcards" | "clinical-case" | "recall-plan" | "compare" | "histology" | "physiology" | "biochemistry" | "pathology" | "microbiology" | "immunology" | "anatomy-recall" | "exam-coach" | "subject-doctor";
type Message = { role: "user" | "assistant"; text: string; general?: boolean };

/** Her wording for the quiet nudge under an answer that came from the general
 *  model. Edit this one object to change it. */
const GENERAL_ANSWER_NUDGE = {
  ar: "ده رد عام. ارفع محاضرة من مادتك عشان الإجابة تبقى من كتابك أنت.",
  en: "This is a general answer. Upload one of your lectures to get an answer grounded in your own notes.",
  link: "Upload a lecture",
};
type ExamDifficulty = "university" | "medium" | "hard";
type AIStatus = { configured: boolean; studyConfigured?: boolean; providerCount: number; providers?: Array<{ name: string; model: string }> };

const modes: Array<{id:Mode;label:string;title:string;placeholder:string;description:string;icon:LucideIcon}> = [
{id:"tutor",label:"AI Tutor",title:"Understand the concept, not just memorize it.",placeholder:"Ask about a concept, pathway, process or lecture…",description:"Step-by-step lessons and self-checks.",icon:MessageSquareText},
{id:"anatomy",label:"Anatomy Tutor",title:"Build a clear mental map of the human body.",placeholder:"Ask about a region, structure, nerve, vessel or relation…",description:"Regions, relations, supply, innervation and clinical links.",icon:Activity},
{id:"pharmacology",label:"Pharmacology",title:"Connect drug classes, mechanisms and effects.",placeholder:"Ask about a drug, class, mechanism or adverse effect…",description:"MOA, indications, adverse effects and interactions.",icon:Pill},
{id:"explain",label:"Mistake Explainer",title:"Turn a wrong answer into a useful lesson.",placeholder:"Paste the question, your answer and the correct answer…",description:"Find the misconception and why the distractor is wrong.",icon:BookOpen},
{id:"subject-doctor",label:"Dr. Subject",title:"Your personal lecturer is ready to teach you.",placeholder:"Tell Dr. Subject what still feels confusing…",description:"A private lesson built around your exact mistakes.",icon:Stethoscope},
{id:"mnemonic",label:"Mnemonic Builder",title:"Make high-yield facts easier to remember.",placeholder:"What list, pathway or drug family do you need to remember?",description:"Acronyms, stories and memory cues without changing facts.",icon:Brain},
{id:"simplify",label:"Lecture Simplifier",title:"Make dense lecture notes easier to understand.",placeholder:"What part of your lecture should we simplify?",description:"Plain-language explanations and a faithful recap.",icon:Languages},
{id:"quiz",label:"Quiz Generator",title:"Test your understanding with fresh questions.",placeholder:"Choose a topic or paste lecture material to turn into a quiz…",description:"Practice questions with answer key and rationales.",icon:ClipboardList},
{id:"flashcards",label:"Flashcard Creator",title:"Turn your lecture into active-recall cards.",placeholder:"Which material should become front/back flashcards?",description:"Atomic cards designed for retrieval and spaced review.",icon:BookMarked},
{id:"clinical-case",label:"Case Coach",title:"Practice clinical reasoning with fictional cases.",placeholder:"Choose a topic or ask for a fictional educational case…",description:"Guided reasoning, not patient-specific advice.",icon:Stethoscope},
{id:"compare",label:"Compare Concepts",title:"See the important differences side by side.",placeholder:"Which two structures, diseases or drug classes should we compare?",description:"Similarities, differences and common confusions.",icon:Atom},
{id:"recall-plan",label:"Study Plan AI",title:"Turn your learning data into a focused plan.",placeholder:"Ask for adjustments to your next study sessions…",description:"Prioritized study actions informed by your Recall Twin.",icon:Target},
{id:"histology",label:"Histology",title:"Learn to recognize tissues and microscopic patterns.",placeholder:"Describe the tissue or paste your histology notes…",description:"Tissue layers, cells, identifying features and comparisons.",icon:Microscope},
{id:"physiology",label:"Physiology",title:"Understand how the body works step by step.",placeholder:"Ask about a process, feedback loop or mechanism…",description:"Mechanisms, regulation, graphs and clinical links.",icon:Activity},
{id:"biochemistry",label:"Biochemistry",title:"Make pathways and enzymes easier to follow.",placeholder:"Which pathway, enzyme or metabolic concept…",description:"Pathway maps, regulation, inputs and outputs.",icon:FlaskConical},
{id:"pathology",label:"Pathology",title:"Connect causes to disease mechanisms.",placeholder:"Ask about a disease process or pathology topic…",description:"Etiology, pathogenesis, morphology and complications.",icon:Stethoscope},
{id:"microbiology",label:"Microbiology",title:"Remember organisms and their key differences.",placeholder:"Which organism or group are you studying…",description:"Organism profiles, virulence and lab identification.",icon:Dna},
{id:"immunology",label:"Immunology",title:"Make immune pathways easier to understand.",placeholder:"Ask about cells, antibodies or immune mechanisms…",description:"Cells, molecules and immune response sequences.",icon:Atom},
{id:"anatomy-recall",label:"Anatomy Recall",title:"Practice anatomy with active-recall prompts.",placeholder:"Choose a region, nerve, muscle or organ…",description:"Relations, attachments, supply and innervation drills.",icon:Brain},
{id:"exam-coach",label:"University Exam Coach",title:"Practice at university exam level.",placeholder:"Enter your faculty/program, subject, topic, number of questions and question types…",description:"Simulated MCQ, T/F, matching, short notes and essays.",icon:ClipboardList}
];
const featuredModeIds = ["tutor","subject-doctor","explain","simplify"];
const featuredModes = featuredModeIds.map(id=>modes.find(item=>item.id===id)).filter((item):item is typeof modes[number]=>Boolean(item));
function isMode(value:unknown):value is Mode{return typeof value==="string"&&modes.some(item=>item.id===value);}

export default function AITutor(){
 const { t } = useLanguage();
 const location=useLocation();
 const navigate=useNavigate();
 const incomingContext=typeof location.state?.context==="string"?location.state.context:"";
 const initialMode:Mode=isMode(location.state?.mode)?location.state.mode:"tutor";
 const [mode,setMode]=useState<Mode>(initialMode);
 const incomingMessage=typeof location.state?.message==="string"?location.state.message:"";
 const [message,setMessage]=useState(incomingMessage);
 const [context,setContext]=useState(incomingContext);
 const [examDifficulty,setExamDifficulty]=useState<ExamDifficulty>("university");
 const [examCount,setExamCount]=useState("10");
 const [questionFormat,setQuestionFormat]=useState("match");
 const [messages,setMessages]=useState<Message[]>([]);
 const [busy,setBusy]=useState(false);
 // The nudge is shown once per account, never again after they upload a lecture.
 const [nudgeState,setNudgeState]=useState<{show:boolean;hasUploads:boolean}>({show:false,hasUploads:false});
 const nudgeRecorded=useRef(false);
 const [showAllModes,setShowAllModes]=useState(false);
 const [showVoice,setShowVoice]=useState(false);
 const [showContext,setShowContext]=useState(Boolean(incomingContext));
 const contextRequired=mode==="exam-coach"||mode==="quiz";
 const contextOpen=showContext||contextRequired;
 const contextLabel=mode==="exam-coach"?"Upload reference / paste text":"Course notes or source context";
 const contextHint=mode==="exam-coach"?"required for all exam levels":mode==="quiz"?"required for quizzes":"optional · never paste identifiable patient information";
 const chatRef=useRef<HTMLDivElement|null>(null);
 // The mode list sits above the conversation, so on a phone a new answer lands
 // two screens down and looks like nothing happened. Bring it into view.
 useEffect(()=>{ if(!messages.length&&!busy) return; const node=chatRef.current; if(!node) return; node.scrollIntoView({behavior:"smooth",block:"start"}); },[messages.length,busy]);
 const [error,setError]=useState("");
 const [aiStatus,setAiStatus]=useState<AIStatus|null>(null);
 useEffect(()=>{let active=true;fetch(apiUrl("/api/ai/status"),{credentials:"include"}).then(async response=>{const payload=await response.json().catch(()=>({}));if(response.ok&&active)setAiStatus(payload as AIStatus);}).catch(()=>{if(active)setAiStatus({configured:false,providerCount:0});});return()=>{active=false;};},[]);
 useEffect(()=>{let active=true;fetch(apiUrl("/api/ai/nudge-state"),{credentials:"include"}).then(async r=>{const p=await r.json().catch(()=>({}));if(r.ok&&active)setNudgeState({show:p.show===true,hasUploads:p.hasUploads===true});}).catch(()=>undefined);return()=>{active=false;};},[]);
 useEffect(()=>{const last=messages[messages.length-1];if(!last||last.role!=="assistant"||!last.general||nudgeRecorded.current)return;if(!nudgeState.show)return;nudgeRecorded.current=true;void fetch(apiUrl("/api/ai/nudge-seen"),{method:"POST",credentials:"include"}).then(()=>setNudgeState(c=>({...c,show:false}))).catch(()=>undefined);},[messages,nudgeState.show]);
 // A question that names material they have not uploaded makes the nudge useful
 // again, even after they have seen it once.
 // Voice follows the student's own material or question instead of defaulting to
 // English: a student typing in Arabic and speaking Arabic should not have to
 // change a selector first.
 const isArabic=(value:string)=>{const letters=value.replace(/[^\p{L}]/gu,"");if(!letters)return false;let a=0;for(const ch of letters)if(/[\u0600-\u06FF]/.test(ch))a+=1;return a/letters.length>0.3;};
 const preferredVoiceLanguage:"en-US"|"ar-EG"=isArabic(context)||isArabic(message)||isArabic(messages.filter(m=>m.role==="user").slice(-1)[0]?.text||"")?"ar-EG":"en-US";
 const MENTIONS_MATERIAL=/(lecture|chapter|course|slide|pdf|file|محاضر|فصل|كورس|مقرر|ملف|سلايد)/i;
 const questionBefore=()=>{for(let i=messages.length-2;i>=0;i-=1)if(messages[i].role==="user")return messages[i].text;return "";};
 const nudgeVisible=()=>{if(!nudgeState.show){return !nudgeState.hasUploads&&MENTIONS_MATERIAL.test(questionBefore());}return true;};
 const latestAnswer=[...messages].reverse().find(item=>item.role==="assistant")?.text||"";
 const activeMode=modes.find(item=>item.id===mode)||modes[0];
 async function submit(event:FormEvent){event.preventDefault();const question=message.trim();if(!question||busy)return;const requestMessage=mode==="exam-coach"?`${question}\n\nExam settings: generate ${examCount} questions; question format: ${questionFormat==="match"&&examDifficulty==="university"?"match the uploaded reference":questionFormat==="match"?"mixed question types":questionFormat}.` : question;if((mode==="exam-coach"||mode==="quiz")&&context.trim().length<80){setError("Paste at least 80 characters of study notes first.");return;}setError("");setMessages(current=>[...current,{role:"user",text:question}]);setMessage("");setBusy(true);try{const requestBody={mode,message:requestMessage,history:messages.slice(-10).map(({role,text})=>({role,content:text})),context:context.trim(),examDifficulty};if(mode==="exam-coach"||mode==="quiz"){const response=await fetch(apiUrl("/api/ai/chat"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(requestBody)});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.message||"Could not get an AI response.");if(typeof payload.answer!=="string"||!payload.answer.trim())throw new Error("The AI provider returned an empty answer. Please try again.");setMessages(current=>[...current,{role:"assistant",text:payload.answer,general:payload.generalAnswer===true}]);}else{const response=await fetch(apiUrl("/api/ai/chat/stream"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(requestBody)});if(!response.ok||!response.body){const payload=await response.json().catch(()=>({}));throw new Error(payload.message||"Could not get an AI response.");}setMessages(current=>[...current,{role:"assistant",text:""}]);const reader=response.body.getReader();const decoder=new TextDecoder();let buffer="";let answer="";let failure="";let general=false;while(true){const{value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const blocks=buffer.split("\n\n");buffer=blocks.pop()||"";for(const block of blocks){const line=block.split("\n").find(part=>part.startsWith("data:"));if(!line)continue;let event:any={};try{event=JSON.parse(line.slice(5).trim());}catch{continue;}if(event.generalAnswer===true)general=true;if(typeof event.text==="string"){answer=event.text;setMessages(current=>{const copy=[...current];copy[copy.length-1]={role:"assistant",text:answer,general};return copy;});}if(typeof event.error==="string")failure=event.error;}}if(!answer.trim())throw new Error(failure||"The AI provider returned an empty answer. Please try again.");if(failure)setError(failure);}}catch(cause){setMessages(current=>{const cleaned=current.length&&current[current.length-1].role==="assistant"&&!current[current.length-1].text?current.slice(0,-1):current;return cleaned.length&&cleaned[cleaned.length-1].role==="user"&&cleaned[cleaned.length-1].text===question?cleaned.slice(0,-1):cleaned;});setMessage(question);setError(cause instanceof Error?cause.message:"Something went wrong. Please try again.");}finally{setBusy(false);}}
 return <main className="ai-page">
  <div className="ai-topbar"><Link to="/dashboard" className="ai-back"><ArrowLeft size={16}/> {t("Dashboard")}</Link><span className="ai-brand"><span>R</span> RECALLDOSE AI</span></div>
  <section className="ai-shell">
   <div className="ai-heading"><span className="ai-eyebrow">AI TUTOR</span><h1>{t("Ask about")} <span>{t("your material.")}</span></h1><p>{t("Four ways in. Everything else is one tap away.")}</p></div>
   <div className="ai-mode-grid" role="tablist" aria-label={t("AI learning modules")}>{(showAllModes?modes:featuredModes).map(item=>{const Icon=item.icon;return <button type="button" role="tab" aria-selected={mode===item.id} className={mode===item.id?"active":""} key={item.id} onClick={()=>setMode(item.id)}><span className="ai-mode-icon"><Icon size={18}/></span><strong>{t(item.label)}</strong><small>{t(item.description)}</small></button>;})}</div>
   <button type="button" className="ai-more-modes" onClick={()=>setShowAllModes(v=>!v)} aria-expanded={showAllModes}>{showAllModes?t("Show fewer modes"):`${t("Show all")} ${modes.length} ${t("modes")}`} {showAllModes?"⌃":"⌄"}</button>
   {(mode==="exam-coach"||mode==="quiz")&&<div className="ai-notice"><Sparkles size={18}/><div><strong>{aiStatus?.studyConfigured?"Study AI ready":aiStatus?"Study AI unavailable":"Checking study AI…"}</strong><p>Questions use your study notes. Study aid only, not medical advice.</p></div></div>}
   <form className="ai-compose" onSubmit={event=>void submit(event)}><h2 className="ai-compose-title">{t("Your question")}</h2>{mode==="exam-coach"&&<div className="ai-exam-level"><strong>{t("Choose your exam level")}</strong><div className="ai-exam-level-options"><button type="button" className={examDifficulty==="university"?"active":""} onClick={()=>setExamDifficulty("university")}>{t("University level")} <small>{t("Match an uploaded file")}</small></button><button type="button" className={examDifficulty==="medium"?"active":""} onClick={()=>setExamDifficulty("medium")}>{t("Medium")} <small>{t("AI-generated practice")}</small></button><button type="button" className={examDifficulty==="hard"?"active":""} onClick={()=>setExamDifficulty("hard")}>{t("Hard")} <small>{t("Deeper application")}</small></button></div><p>{examDifficulty==="university"?t("Upload a previous exam or lecture. The AI will study its question style and create a new exam in a similar format."):examDifficulty==="medium"?t("The AI will create a balanced exam from your study notes."):t("The AI will create challenging questions that test analysis, application and connections between concepts in your study notes.")}</p><div className="ai-exam-settings"><label>{t("Number of questions")}<select value={examCount} onChange={event=>setExamCount(event.target.value)}><option value="10">{t("10 questions")}</option><option value="20">{t("20 questions")}</option></select></label><label>{t("Question format")}<select value={questionFormat} onChange={event=>setQuestionFormat(event.target.value)}><option value="match">{t("Match uploaded file / mixed")}</option><option value="MCQ only">{t("MCQ only")}</option><option value="True / False only">{t("True / False only")}</option><option value="Short answer and essay">{t("Short answer / essay")}</option><option value="Mixed MCQ, True / False and written">{t("Mixed questions")}</option></select></label></div></div>}<textarea className="ai-question-box" aria-label={t("Your question")} value={message} onChange={event=>setMessage(event.target.value)} rows={3} maxLength={4000} placeholder={t(activeMode.placeholder)} required/><div className="ai-compose-actions"><button type="submit" className="ai-ask" disabled={busy||message.trim().length<2||((mode==="exam-coach"||mode==="quiz")&&context.trim().length<80)}>{busy?t("Working…"):t("Ask →")}</button><button type="button" className="ai-voice-toggle" onClick={()=>setShowVoice(value=>!value)} aria-expanded={showVoice}>{t("Voice")}</button></div>{showVoice&&<VoiceControls text={latestAnswer} preferredLanguage={preferredVoiceLanguage} onTranscript={transcript=>setMessage((current: string)=>current?`${current} ${transcript}`:transcript)} disabled={busy}/>}{mode==="exam-coach"&&examDifficulty==="university"&&<div className="ai-source-required"><strong>{t("For a realistic university-level exam")}</strong><p>{t("Give the AI at least one section from your lecture or a previous exam from your faculty. It will analyze the wording, depth, difficulty and question patterns, then create new practice questions in a similar style. It will not copy or claim generated questions are authentic past-paper questions.")}</p><button type="button" onClick={()=>navigate("/upload-ocr",{state:{returnTo:"/ai-tutor",mode:"exam-coach"}})}><ClipboardList size={16}/> {t("Upload lecture section / previous exam")}</button><small>{t("Supported uploads: text PDF, scanned image and text files. Review extracted text before sending it to AI.")}</small></div>}<button type="button" className="ai-context-toggle" onClick={()=>setShowContext(value=>!value)} aria-expanded={contextOpen}>{contextOpen?t("Hide lecture notes"):(contextRequired?t("Lecture notes (required)"):t("Add lecture notes (optional)"))}</button>{contextOpen&&<><label htmlFor="ai-context">{contextLabel} <span>{contextHint}</span></label><textarea id="ai-context" value={context} onChange={event=>setContext(event.target.value)} rows={4} maxLength={10000} placeholder={mode==="exam-coach"?t("You can also paste text from your previous exam or lecture here…"):t("Paste a short excerpt from your lecture, a textbook topic or Recall Twin study metrics…")}/></>}{error&&<div className="ai-error-block"><p className="ai-error" role="alert">{error}</p>{/not available/i.test(error)&&<p className="ai-error-next">{t("While that is being connected:")} <Link to="/recall">{t("start a recall session")}</Link> {t("or")} <Link to="/exams">{t("sit a practice exam")}</Link>. {t("Your notes, flashcards and mistake bank keep working.")}</p>}</div>}<p className="ai-disclaimer">{t("Educational support only, not medical advice. Voice input and read-aloud use your browser/device speech services; do not dictate patient-identifying details.")}</p></form>
   <div className="ai-chat" aria-live="polite" ref={chatRef}>{messages.length===0?<div className="ai-empty"><h2>{t("Your answer appears here")}</h2><p>{t("Pick a mode, ask your question, and the lesson lands in this space.")}</p><div className="ai-suggestions">{["Explain a difficult concept step by step","Build a quiz with answers and explanations"].map(suggestion=><button type="button" key={suggestion} onClick={()=>setMessage(suggestion)}>{t(suggestion)}</button>)}</div></div>:messages.map((item,index)=><article key={`${item.role}-${index}`} className={`ai-message ${item.role}`}><span className="ai-message-icon">{item.role==="assistant"?<Sparkles size={16}/>:"You"}</span><div className="ai-message-text"><FormattedMessage content={item.text} />{item.role==="assistant"&&item.general&&nudgeVisible()&&<div className="ai-general-nudge"><span lang="ar" dir="rtl">{GENERAL_ANSWER_NUDGE.ar}</span><span>{GENERAL_ANSWER_NUDGE.en}</span><Link to="/upload-ocr">{GENERAL_ANSWER_NUDGE.link}</Link></div>}</div></article>)}{busy&&<div className="ai-thinking"><span/><span/><span/> Working on your study request…</div>}</div>
   
  </section>
 </main>;
}

