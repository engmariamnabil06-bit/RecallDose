import { useEffect, useRef, useState, type FormEvent } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Activity, ArrowLeft, Atom, BookMarked, BookOpen, Brain, ClipboardList, Languages, MessageSquareText, Pill, Send, Sparkles, Stethoscope, Target, WandSparkles, Microscope, FlaskConical, Dna, type LucideIcon } from "lucide-react";
import { apiUrl, postLectureFile, extractUpload } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import FormattedMessage from "../components/FormattedMessage";
import VoiceControls from "../components/VoiceControls";
import "./ai-tutor.css";
import { apiMessage } from "../lib/apiMessage";

type Mode = "tutor" | "explain" | "mnemonic" | "anatomy" | "pharmacology" | "simplify" | "quiz" | "flashcards" | "clinical-case" | "recall-plan" | "compare" | "histology" | "physiology" | "biochemistry" | "pathology" | "microbiology" | "immunology" | "anatomy-recall" | "exam-coach" | "subject-doctor";
type Message = { role: "user" | "assistant"; text: string; general?: boolean };

/** The quiet line under an answer that is not grounded in the student's own material. No mention of engines, assistants or allowances: a student cannot act on any of that. Her wording for the quiet nudge under an answer that came from the general
 *  model. Edit this one object to change it. */
const GENERAL_ANSWER_NUDGE = {
  ar: "الإجابة دي مش من محاضرتك. ارفع محاضرة من مادتك عشان الإجابة تبقى منها.",
  en: "This answer is not from your notes. Upload one of your lectures to get one that is.",
  link: "Upload a lecture",
};
type ExamDifficulty = "university" | "medium" | "hard";
type AIStatus = { configured: boolean; studyConfigured?: boolean; providerCount: number; providers?: Array<{ name: string; model: string }> };

const modes: Array<{id:Mode;label:string;title:string;placeholder:string;description:string;icon:LucideIcon}> = [
{id:"tutor",label:"AI Tutor",title:"Understand the mechanism, then memorise it.",placeholder:"Ask about a concept, pathway, process or lecture…",description:"Step-by-step lessons and self-checks.",icon:MessageSquareText},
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
 const { t, tn } = useLanguage();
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
 // A note sent here from the study tools arrives with a question already written,
 // so it is asked once on arrival: the student pressed "Explain with AI", and that
 // press is the click. If the request fails the question stays in the box.
 const autoAsked=useRef(false);
 useEffect(()=>{
  if(autoAsked.current||!incomingMessage||!incomingContext)return;
  autoAsked.current=true;
  const timer=window.setTimeout(()=>{void submit({preventDefault(){}} as FormEvent);},350);
  return ()=>window.clearTimeout(timer);
 },[]);
 const [showVoice,setShowVoice]=useState(false);
 const [showContext,setShowContext]=useState(Boolean(incomingContext));
 const [attaching,setAttaching]=useState(false);
 const [attachNote,setAttachNote]=useState("");
 const fileRef=useRef<HTMLInputElement|null>(null);
 /**
  * A file dropped on the tutor becomes the material it answers from. The text is
  * read on the server exactly as an upload reads it, so the tutor and the upload
  * page cannot disagree about what the lecture says.
  */
 async function attachFile(file:File){
   if(!file||attaching) return;
   setAttaching(true); setAttachNote("");
   try{
     const sent=await postLectureFile(file);
     const payload=sent.data;
     if(!sent.ok) throw new Error(apiMessage(payload, t, "That file could not be read."));
     // The upload stores the file; the text is read in its own request.
     if(payload?.upload?.extractionPending){
       const read=await extractUpload(payload.upload.id);
       if(read.upload) payload.upload=read.upload;
       else throw new Error(read.message||"Your file is saved, but its text could not be read yet.");
     }
     const text=String(payload?.upload?.extractedText||"").trim();
     if(!text) throw new Error(t("No readable text came out of that file. If it is a scan, upload clearer page images."));
     setContext((current:string)=>((current?current+"\n\n":"")+text).slice(0,60000));
     setShowContext(true);
     setAttachNote(tn("Added {n} characters from {file} to the notes below.",{n:text.length,file:file.name}));
   }catch(cause){
     setAttachNote(cause instanceof Error?cause.message:"That file could not be read.");
   }finally{ setAttaching(false); if(fileRef.current) fileRef.current.value=""; }
 }
 const contextRequired=mode==="exam-coach"||mode==="quiz";
 const contextOpen=showContext||contextRequired;
 const contextLabel=mode==="exam-coach"?"Upload reference / paste text":"Course notes or source context";
 const contextHint=mode==="exam-coach"?"required for all exam levels":mode==="quiz"?"required for quizzes":"optional · never paste identifiable patient information";
 const chatRef=useRef<HTMLDivElement|null>(null);
 // The mode list sits above the conversation, so on a phone a new answer lands
 // two screens down and looks like nothing happened. Bring it into view.
 useEffect(()=>{ if(!messages.length&&!busy) return; const node=chatRef.current; if(!node) return; node.scrollIntoView({behavior:"smooth",block:"start"}); },[messages.length,busy]);
 const [error,setError]=useState("");const [quiz,setQuiz]=useState<{quizId:string;items:{index:number;stem:string;options:string[]}[];index:number;picked:number|null;result:{correct:boolean;correctIndex:number;explanation:string;source:string|null}|null}|null>(null);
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
 async function submit(event:FormEvent){event.preventDefault();const question=message.trim();if(!question||busy)return;const requestMessage=mode==="exam-coach"?`${question}\n\nExam settings: generate ${examCount} questions; question format: ${questionFormat==="match"&&examDifficulty==="university"?"match the uploaded reference":questionFormat==="match"?"mixed question types":questionFormat}.` : question;if((mode==="exam-coach"||mode==="quiz")&&context.trim().length<80){setError(t("Paste at least 80 characters of study notes first."));return;}setError("");setMessages(current=>[...current,{role:"user",text:question}]);setMessage("");setBusy(true);try{const requestBody={mode,message:requestMessage,history:messages.slice(-10).map(({role,text})=>({role,content:text})),context:context.trim(),examDifficulty};if(mode==="quiz"){const response=await fetch(apiUrl("/api/ai/quiz/start"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({material:context.trim(),count:5})});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(apiMessage(payload, t, "Could not build the quiz."));if(!Array.isArray(payload.items)||payload.items.length===0)throw new Error(t("No questions came back. Try again."));setQuiz({quizId:String(payload.quizId),items:payload.items,index:0,picked:null,result:null});}else if(mode==="exam-coach"){const response=await fetch(apiUrl("/api/ai/chat"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(requestBody)});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(apiMessage(payload, t, "Could not get an AI response."));if(typeof payload.answer!=="string"||!payload.answer.trim())throw new Error(t("The AI provider returned an empty answer. Please try again."));setMessages(current=>[...current,{role:"assistant",text:payload.answer,general:payload.generalAnswer===true}]);}else{const response=await fetch(apiUrl("/api/ai/chat/stream"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(requestBody)});if(!response.ok||!response.body){const payload=await response.json().catch(()=>({}));throw new Error(apiMessage(payload, t, "Could not get an AI response."));}setMessages(current=>[...current,{role:"assistant",text:""}]);const reader=response.body.getReader();const decoder=new TextDecoder();let buffer="";let answer="";let failure="";let general=false;while(true){const{value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const blocks=buffer.split("\n\n");buffer=blocks.pop()||"";for(const block of blocks){const line=block.split("\n").find(part=>part.startsWith("data:"));if(!line)continue;let event:any={};try{event=JSON.parse(line.slice(5).trim());}catch{continue;}if(event.generalAnswer===true)general=true;if(typeof event.text==="string"){answer=event.text;setMessages(current=>{const copy=[...current];copy[copy.length-1]={role:"assistant",text:answer,general};return copy;});}if(typeof event.error==="string")failure=event.error;}}if(!answer.trim())throw new Error(failure||"The AI provider returned an empty answer. Please try again.");if(failure)setError(failure);}}catch(cause){setMessages(current=>{const cleaned=current.length&&current[current.length-1].role==="assistant"&&!current[current.length-1].text?current.slice(0,-1):current;return cleaned.length&&cleaned[cleaned.length-1].role==="user"&&cleaned[cleaned.length-1].text===question?cleaned.slice(0,-1):cleaned;});setMessage(question);setError(cause instanceof Error?cause.message:"Something went wrong. Please try again.");}finally{setBusy(false);}}
 return <main className="ai-page ed-shell">
    <><AppMast /><AppRail /></>
  <div className="ai-topbar"><Link to="/dashboard" className="ai-back"><ArrowLeft size={16}/> {t("Dashboard")}</Link><span className="ai-brand"><span>R</span> RECALLDOSE AI</span></div>
  <section className="ai-shell">
   <div className="ai-heading"><span className="ai-eyebrow">{t("AI TUTOR")}</span><h1>{t("Ask about")} <span>{t("your material.")}</span></h1><p>{t("Four ways in. Everything else is one tap away.")}</p></div>
   <div className="ai-mode-grid" role="tablist" aria-label={t("AI learning modules")}>{(showAllModes?modes:featuredModes).map(item=>{const Icon=item.icon;return <button type="button" role="tab" aria-selected={mode===item.id} className={mode===item.id?"active":""} key={item.id} onClick={()=>setMode(item.id)}><span className="ai-mode-icon"><Icon size={18}/></span><strong>{t(item.label)}</strong><small>{t(item.description)}</small></button>;})}</div>
   <button type="button" className="ai-more-modes" onClick={()=>setShowAllModes(v=>!v)} aria-expanded={showAllModes}>{showAllModes?t("Show fewer modes"):`${t("Show all")} ${modes.length} ${t("modes")}`} {showAllModes?"⌃":"⌄"}</button>
   {(mode==="exam-coach"||mode==="quiz")&&<div className="ai-notice"><Sparkles size={18}/><div><strong>{aiStatus?.studyConfigured?t("Study AI is on"):t("Study AI is off")}</strong><p></p></div></div>}
   <form className="ai-compose" onSubmit={event=>void submit(event)}><h2 className="ai-compose-title">{t("Your question")}</h2>{mode==="exam-coach"&&<div className="ai-exam-level"><strong>{t("Choose your exam level")}</strong><div className="ai-exam-level-options"><button type="button" className={examDifficulty==="university"?"active":""} onClick={()=>setExamDifficulty("university")}>{t("University level")} <small>{t("Match an uploaded file")}</small></button><button type="button" className={examDifficulty==="medium"?"active":""} onClick={()=>setExamDifficulty("medium")}>{t("Medium")} <small>{t("AI-generated practice")}</small></button><button type="button" className={examDifficulty==="hard"?"active":""} onClick={()=>setExamDifficulty("hard")}>{t("Hard")} <small>{t("Deeper application")}</small></button></div><p>{examDifficulty==="university"?t("Upload a previous exam or lecture. The AI will study its question style and create a new exam in a similar format."):examDifficulty==="medium"?t("The AI will create a balanced exam from your study notes."):t("The AI will create challenging questions that test analysis, application and connections between concepts in your study notes.")}</p><div className="ai-exam-settings"><label>{t("Number of questions")}<select value={examCount} onChange={event=>setExamCount(event.target.value)}><option value="10">{t("10 questions")}</option><option value="20">{t("20 questions")}</option></select></label><label>{t("Question format")}<select value={questionFormat} onChange={event=>setQuestionFormat(event.target.value)}><option value="match">{t("Match uploaded file / mixed")}</option><option value="MCQ only">{t("MCQ only")}</option><option value="True / False only">{t("True / False only")}</option><option value="Short answer and essay">{t("Short answer / essay")}</option><option value="Mixed MCQ, True / False and written">{t("Mixed questions")}</option></select></label></div></div>}<textarea className="ai-question-box" aria-label={t("Your question")} value={message} onChange={event=>setMessage(event.target.value)} rows={3} maxLength={4000} placeholder={t(activeMode.placeholder)} required/><div className="ai-compose-actions"><button type="submit" className="ai-ask" disabled={busy||message.trim().length<2||((mode==="exam-coach"||mode==="quiz")&&context.trim().length<80)}>{busy?t("Working…"):t("Ask →")}</button><button type="button" className="ai-voice-toggle" onClick={()=>setShowVoice(value=>!value)} aria-expanded={showVoice}>{t("Voice")}</button><button type="button" className="ai-voice-toggle" onClick={()=>fileRef.current?.click()} disabled={attaching||busy}>{attaching?t("Reading the file…"):t("Attach a file")}</button><input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md" hidden onChange={event=>{const file=event.target.files?.[0]; if(file) void attachFile(file);}}/>{attachNote&&<small className="ai-attach-note">{attachNote}</small>}</div>{showVoice&&<VoiceControls text={latestAnswer} preferredLanguage={preferredVoiceLanguage} onTranscript={transcript=>setMessage((current: string)=>current?`${current} ${transcript}`:transcript)} disabled={busy}/>}{mode==="exam-coach"&&examDifficulty==="university"&&<div className="ai-source-required"><strong>{t("For a realistic university-level exam")}</strong><p>{t("Give the AI at least one section from your lecture or a previous exam from your faculty. It will analyze the wording, depth, difficulty and question patterns, then create new practice questions in a similar style. It will not copy or claim generated questions are authentic past-paper questions.")}</p><button type="button" onClick={()=>navigate("/upload-ocr",{state:{returnTo:"/ai-tutor",mode:"exam-coach"}})}><ClipboardList size={16}/> {t("Upload lecture section / previous exam")}</button><small>{t("Supported uploads: text PDF, scanned image and text files. Review extracted text before sending it to AI.")}</small></div>}<button type="button" className="ai-context-toggle" onClick={()=>setShowContext(value=>!value)} aria-expanded={contextOpen}>{contextOpen?t("Hide lecture notes"):(contextRequired?t("Lecture notes (required)"):t("Add lecture notes (optional)"))}</button>{contextOpen&&<><label htmlFor="ai-context">{contextLabel} <span>{contextHint}</span></label>{context.length>=60000&&<small className="ai-context-limit">{tn("Only the first {n} characters of your notes are sent with a question. Longer material is read from the beginning, so keep the part you are asking about in it.", { n: 60000 })}</small>}<textarea id="ai-context" value={context} onChange={event=>setContext(event.target.value)} rows={4} maxLength={60000} placeholder={mode==="exam-coach"?t("You can also paste text from your previous exam or lecture here…"):t("Paste a short excerpt from your lecture, a textbook topic or Recall Twin study metrics…")}/></>}{error&&<div className="ai-error-block"><p className="ai-error" role="alert">{error}</p>{/not available/i.test(error)&&<p className="ai-error-next">{t("While that is being connected:")} <Link to="/recall">{t("start a recall session")}</Link> {t("or")} <Link to="/exams">{t("sit a practice exam")}</Link>. {t("Your notes, flashcards and mistake bank keep working.")}</p>}</div>}</form>
   <div className="ai-chat" aria-live="polite" ref={chatRef}>{messages.length===0?<div className="ai-empty"><h2>{t("Your answer appears here")}</h2><p>{t("Pick a mode, ask your question, and the lesson lands in this space.")}</p><div className="ai-suggestions">{["Explain a difficult concept step by step","Build a quiz with answers and explanations"].map(suggestion=><button type="button" key={suggestion} onClick={()=>setMessage(suggestion)}>{t(suggestion)}</button>)}</div></div>:messages.map((item,index)=><article key={`${item.role}-${index}`} className={`ai-message ${item.role}`}><span className="ai-message-icon">{item.role==="assistant"?<Sparkles size={16}/>:"You"}</span><div className="ai-message-text"><FormattedMessage content={item.text} />{item.role==="assistant"&&item.general&&nudgeVisible()&&<div className="ai-general-nudge"><span lang="ar" dir="rtl">{GENERAL_ANSWER_NUDGE.ar}</span><span>{GENERAL_ANSWER_NUDGE.en}</span><Link to="/upload-ocr">{GENERAL_ANSWER_NUDGE.link}</Link></div>}</div></article>)}{quiz&&<div className="ai-quiz" role="group" aria-label={t("Practice questions")}><div className="ai-quiz-head"><span>{t("Question")} {quiz.index+1} {t("of")} {quiz.items.length}</span><button type="button" className="ai-quiz-close" onClick={()=>setQuiz(null)} aria-label={t("Close the quiz")}>×</button></div><p className="ai-quiz-stem">{quiz.items[quiz.index].stem}</p><div className="ai-quiz-options">{quiz.items[quiz.index].options.map((option,optionIndex)=><button type="button" key={optionIndex} className={`ai-quiz-option ${quiz.picked===optionIndex?"is-picked":""} ${quiz.result&&quiz.result.correctIndex===optionIndex?"is-correct":""} ${quiz.result&&quiz.picked===optionIndex&&!quiz.result.correct?"is-wrong":""}`} disabled={Boolean(quiz.result)} onClick={async()=>{if(quiz.result)return;setQuiz(current=>current?{...current,picked:optionIndex}:current);try{const response=await fetch(apiUrl("/api/ai/quiz/answer"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({quizId:quiz.quizId,index:quiz.items[quiz.index].index,chosen:optionIndex})});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(apiMessage(payload, t, "Could not check that answer."));setQuiz(current=>current?{...current,result:{correct:payload.correct===true,correctIndex:Number(payload.correctIndex),explanation:String(payload.explanation||""),source:payload.source??null}}:current);}catch(cause){setError(cause instanceof Error?cause.message:"Could not check that answer.");}}}><span className="ai-quiz-letter">{"ABCD"[optionIndex]}</span><span>{option}</span></button>)}</div>{quiz.result&&<div className={`ai-quiz-result ${quiz.result.correct?"is-correct":"is-wrong"}`}><strong>{quiz.result.correct?t("Correct."):t("Not quite.")}</strong><p>{quiz.result.explanation}</p>{quiz.result.source&&<small>{t("From your notes")}: {quiz.result.source}</small>}<div className="ai-quiz-actions">{quiz.index+1<quiz.items.length?<button type="button" className="ai-quiz-next" onClick={()=>setQuiz(current=>current?{...current,index:current.index+1,picked:null,result:null}:current)}>{t("Next question")}</button>:<button type="button" className="ai-quiz-next" onClick={()=>setQuiz(null)}>{t("Finish")}</button>}</div></div>}</div>}{busy&&<div className="ai-thinking"><span/><span/><span/> {t("Working on your study request…")}</div>}</div>
   
  </section>
 </main>;
}

