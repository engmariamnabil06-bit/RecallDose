import SectionScreen from "./landing/SectionScreen";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { BookOpen, Brain, Lightbulb, Music, Smile, Type } from "lucide-react";

type Mode = {
  name: string;
  Icon: typeof Lightbulb;
};

const modes: Mode[] = [
  { name: "Smart", Icon: Lightbulb },
  { name: "Funny", Icon: Smile },
  { name: "Story", Icon: BookOpen },
  { name: "Rhyme", Icon: Music },
  { name: "Acronym", Icon: Type },
];

const modeResponses: Record<
  string,
  {
    title: string;
    text: string;
    tip: string;
    mnemonic: string;
  }
> = {
  Smart: {
    title: "Let's think like a doctor.",
    text:
      "ACE inhibitors reduce the formation of angiotensin II. This decreases vasoconstriction and aldosterone secretion, which helps lower blood pressure.",
    tip:
      "When you see ACE inhibitors in an exam, think: ↓ Ang II → ↓ vasoconstriction → ↓ BP.",
    mnemonic: "ACE = Angiotensin Conversion Ends",
  },
  Funny: {
    title: "Okay, let's make it stick.",
    text:
      "ACE inhibitors basically tell the body: “Hey, let's stop making so much angiotensin II!” Less angiotensin II means less squeezing of blood vessels.",
    tip:
      "Think of ACE as the body's “pressure maker.” Block it → pressure goes down.",
    mnemonic: "ACE says: “Enough pressure!”",
  },
  Story: {
    title: "Picture this...",
    text:
      "Imagine your blood vessels as roads. Angiotensin II is the traffic officer telling every road to squeeze tighter. ACE inhibitors remove that signal, so the roads relax.",
    tip:
      "Visualize relaxed vessels whenever you see ACE inhibitors.",
    mnemonic: "No ACE → roads relax.",
  },
  Rhyme: {
    title: "Let's make it rhyme.",
    text:
      "Block ACE, let pressure fall. Less Ang II means less squeeze overall.",
    tip:
      "Short rhymes can help you retrieve mechanisms quickly during exams.",
    mnemonic: "Block ACE → Less squeeze.",
  },
  Acronym: {
    title: "One tiny memory hook.",
    text:
      "Use ACE as your recall trigger: Angiotensin Conversion Ends. It points you directly toward reduced Ang II formation.",
    tip:
      "Build your own trigger words instead of memorizing long paragraphs.",
    mnemonic: "ACE = Angiotensin Conversion Ends",
  },
};

const DrRecall = () => {
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [activeMode, setActiveMode] = useState("Smart");
  const [isTyping, setIsTyping] = useState(false);
  // These buttons used to have no handler at all, so on the live site they did
  // nothing. They now act on the demo in front of the visitor and always say
  // what happened, including when the browser refuses to copy.
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const section = sectionRef.current;

    if (!section) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.15 }
    );

    observer.observe(section);

    return () => observer.disconnect();
  }, []);

  const response = modeResponses[activeMode];

  function explainAgain() {
    setIsTyping(true);
    setNotice(`Explained again in ${activeMode.toLowerCase()} mode.`);
    window.setTimeout(() => setIsTyping(false), 550);
  }

  function createMemoryTrick() {
    setNotice(`Memory trick: ${response.mnemonic}`);
  }

  function anotherQuestion() {
    const index = modes.findIndex((item) => item.name === activeMode);
    const next = modes[(index + 1) % modes.length].name;
    handleModeChange(next);
    setNotice(`Another way to remember it: ${next.toLowerCase()} mode.`);
  }

  async function saveTrick() {
    const text = `${response.mnemonic}. ${response.text}`;
    try {
      if (!navigator.clipboard) throw new Error(t("no clipboard"));
      await navigator.clipboard.writeText(text);
      setNotice(t("Saved: the trick is on your clipboard, ready to paste into your notes."));
    } catch {
      setNotice(t("This browser would not let the page copy for you. Select the memory trick above and copy it yourself."));
    }
  }

  const handleModeChange = (mode: string) => {
    if (mode === activeMode) return;

    setIsTyping(true);
    setActiveMode(mode);

    setTimeout(() => {
      setIsTyping(false);
    }, 550);
  };

  return (
    <section
      ref={sectionRef}
      className={`dr-recall-section ${
        isVisible ? "dr-recall-visible" : ""
      }`}
    >
      <div className="dr-recall-container">

        {/* The heading stands on its own type; the AI surface below is the
            visual for this section, so no stock photograph sits beside it. */}
        <div className="dr-recall-band">
        <div className="dr-recall-heading">
          <span className="section-eyebrow">{t("MEET DR. RECALL · INTERACTIVE PREVIEW")}</span>

          <h2>{t("Ask why")}<span>{t("you got it wrong.")}</span>
          </h2>

          <p>{t("Starts with the option you picked.")}<br />{t("Then it explains why it fails and gives you a hook: a sentence, a contrast, or a mnemonic you can repeat in the exam.")}</p>
        </div>
        </div>

        {/* Main AI Area */}
        <div className="dr-recall-main">

          <div className="dr-ai-glow"></div>

          {/* AI Header */}
          <div className="dr-ai-header">
            <div className="dr-ai-profile">
              <div className="dr-ai-avatar">
                <span><Brain size={20} strokeWidth={1.7}/></span>
              </div>

              <div>
                <div className="dr-ai-name-row">
                  <h3>Dr. Recall</h3>
                  <span className="ai-badge">AI</span>
                </div>

                <div className="dr-ai-status">
                  <span></span>{t("Your recall assistant")}</div>
              </div>
            </div>

            <div className="dr-ai-online">
              <span></span>{t("INTERACTIVE PREVIEW")}</div>
          </div>

          {/* Conversation */}
          <div className="dr-conversation">

            {/* User Message */}
            <div className="dr-message user-message">
              <div className="message-label">YOU</div>

              <div className="user-bubble">{t("Why did I get this question wrong?")}</div>
            </div>

            {/* AI Message */}
            <div className="dr-message ai-message">
              <div className="message-label">
                DR. RECALL
              </div>

              <div className="ai-bubble">

                {isTyping ? (
                  <div className="typing-indicator">
                    <span></span>
                    <span></span>
                    <span></span>
                  </div>
                ) : (
                  <>
                    <h4>{t(response.title)}</h4>

                    <p>{t(response.text)}</p>

                    <div className="exam-tip">
                      <div className="tip-icon"><Lightbulb size={16} strokeWidth={1.7}/></div>

                      <div>
                        <span>{t("EXAM TIP")}</span>
                        <p>{t(response.tip)}</p>
                      </div>
                    </div>
                  </>
                )}

              </div>
            </div>

          </div>

          {/* Modes */}
          <div className="dr-mode-area">

            <div className="dr-mode-heading">
              <span>{t("HOW SHOULD I EXPLAIN IT?")}</span>
              <small>{t("Choose your recall style")}</small>
            </div>

            <div className="dr-modes">
              {modes.map((mode) => (
                <button
                  key={mode.name}
                  className={`dr-mode ${
                    activeMode === mode.name
                      ? "dr-mode-active"
                      : ""
                  }`}
                  onClick={() =>
                    handleModeChange(mode.name)
                  }
                >
                  <mode.Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                  {t(mode.name)}
                </button>
              ))}
            </div>

          </div>

          {/* Memory Trick */}
          <div className="dr-memory-card">

            <div className="memory-icon">
              <Lightbulb size={18} strokeWidth={1.7}/>
            </div>

            <div className="memory-content">
              <span>{t("MEMORY TRICK")}</span>

              <h4>{t(response.mnemonic)}</h4>

              <p>{t("A quick recall hook generated to help you remember the concept.")}</p>
            </div>

            <button type="button" className="memory-save" onClick={() => void saveTrick()}>
              <span>＋</span>{t("Save")}</button>

          </div>

          {/* Actions */}
          <div className="dr-actions">

            <button type="button" className="dr-secondary-action" onClick={explainAgain}>
              <span>↻</span>{t("Explain Again")}</button>

            <button type="button" className="dr-secondary-action" onClick={createMemoryTrick}>
              <Lightbulb size={15} strokeWidth={1.7}/>{t("Create Memory Trick")}</button>

            <button type="button" className="dr-primary-action" onClick={anotherQuestion}>{t("Give Me Another Question")}<span>→</span>
            </button>

          </div>

          {notice && <p className="dr-notice" role="status">{notice}</p>}

        </div>

        {/* Feature Cards */}
        <div className="dr-feature-grid">

          <div className="dr-feature-card">
            <div className="dr-feature-icon purple">
              ?
            </div>

            <div>
              <span>{t("UNDERSTAND")}</span>
              <h3>{t("Know why you were wrong.")}</h3>
              <p>{t("Every explanation starts from the wrong option you picked.")}</p>
            </div>

            <div className="feature-arrow">↗</div>
          </div>

          <div className="dr-feature-card">
            <div className="dr-feature-icon blue">
              <Brain size={18} strokeWidth={1.7}/>
            </div>

            <div>
              <span>{t("REMEMBER")}</span>
              <h3>{t("Build memory tricks.")}</h3>
              <p>{t("Turn difficult concepts into simple recall hooks you can actually remember.")}</p>
            </div>

            <div className="feature-arrow">↗</div>
          </div>

          <div className="dr-feature-card">
            <div className="dr-feature-icon green">
              ↗
            </div>

            <div>
              <span>{t("ADAPT")}</span>
              <h3>{t("Learn from your patterns.")}</h3>
              <p>
                {t("Recalldose can spot repeated mistakes and guide your next practice session.")}
              </p>
            </div>

            <div className="feature-arrow">↗</div>
          </div>

          <div className="dr-feature-card">
            <div className="dr-feature-icon orange">
              ⚡
            </div>

            <div>
              <span>{t("PRACTICE")}</span>
              <h3>{t("Never stop at one question.")}</h3>
              <p>
                {t("Ask Dr. Recall for another question whenever you're ready to test yourself.")}
              </p>
            </div>

            <div className="feature-arrow">↗</div>
          </div>

        </div>

        {/* Bottom */}
        <div className="dr-recall-bottom">
          <span>{t("More than an AI chatbot.")}</span>
          <strong>{t("A smarter way to recall.")}</strong>
        </div>

        <SectionScreen src="/landing/shot-mistakes.png" alt="The mistake bank: wrong answers kept with the topics they came from." />

      </div>
    </section>
  );
};

export default DrRecall;