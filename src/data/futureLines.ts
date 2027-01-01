/**
 * The lines that push a student on their future page.
 *
 * They are written copy, not generated: the page costs nothing to produce,
 * opens instantly, and says the same thing to the same student twice. Each line
 * is a template over the numbers the page already carries, so a line about a
 * streak is only ever shown with a real streak in it.
 *
 * Three groups, one line picked from each: where they are now, what to do next,
 * and who they are becoming.
 */
export type FutureLineInput = {
  name: string;
  dream: string;
  streak: number;
  answered: number;
  accuracy: number | null;
  weakest: string | null;
};

export type Bilingual = { en: string; ar: string };

/** Where they are now: the streak and the pile of questions behind them. */
const PROGRESS_LINES: Bilingual[] = [
  {
    en: "Day {streak} of showing up. {dream} is built on days exactly like this one.",
    ar: "اليوم {streak} وأنت مستمر. {dream} بيتبني بأيام زي النهاردة بالظبط.",
  },
  {
    en: "{answered} questions behind you, and not one of them was wasted.",
    ar: "{answered} سؤال وراك، ولا واحد فيهم راح على الفاضي.",
  },
  {
    en: "The streak is {streak}. Skip tomorrow and it starts again from one.",
    ar: "الستريك {streak} يوم. لو فوّت بكرة هيرجع من واحد.",
  },
  {
    en: "{answered} questions answered so far. Tomorrow that number is bigger.",
    ar: "{answered} سؤال جاوبتهم لحد دلوقتي. بكرة الرقم ده أكبر.",
  },
  {
    en: "Day {streak}. The exam will not ask how you felt, only what you answered.",
    ar: "اليوم {streak}. الامتحان مش هيسألك كنت حاسس بإيه، هيسألك جاوبت إيه.",
  },
  {
    en: "The streak is {streak}. It breaks on the day you skip, not on the day you are tired.",
    ar: "الستريك {streak}. بيتكسر في اليوم اللي تفوّته، مش في اليوم اللي تكون فيه تعبان.",
  },
  {
    en: "This half of the page is empty on purpose. It fills in from the questions you answer, not from anything we write here.",
    ar: "النص ده من الصفحة فاضي عن قصد. بيتملي من الأسئلة اللي بتحلها، مش من كلام بنكتبه هنا.",
  },
];

/** What to do next: accuracy, the weakest subject, the mistake bank. */
const FOCUS_LINES: Bilingual[] = [
  {
    en: "Accuracy is {accuracy}. Speed comes later; accuracy comes from the questions you redo.",
    ar: "الدقة {accuracy}. السرعة بتيجي بعدين، الدقة بتيجي من الأسئلة اللي بترجع تحلها.",
  },
  {
    en: "{weakest} is the weakest subject right now. Twenty questions there today beat an hour of rereading.",
    ar: "{weakest} أضعف مادة عندك دلوقتي. عشرين سؤال فيها النهاردة أحسن من ساعة قراءة.",
  },
  {
    en: "Every wrong answer you keep is a question you will not miss in the exam.",
    ar: "كل غلطة بتحتفظ بيها سؤال مش هتغلط فيه في الامتحان.",
  },
  {
    en: "You do not need to feel ready. You need the next twenty questions.",
    ar: "مش محتاج تحس إنك جاهز. محتاج العشرين سؤال الجايين.",
  },
  {
    en: "{weakest} will not fix itself. Ten minutes there, now, while it is still cheap.",
    ar: "{weakest} مش هتتظبط لوحدها. عشر دقايق فيها، دلوقتي، وهي لسه سهلة.",
  },
  {
    en: "The mistake bank is not a punishment. It is the shortest revision list you own.",
    ar: "بنك الأخطاء مش عقاب. ده أقصر ليستة مراجعة عندك.",
  },
  {
    en: "Pick one subject and answer three questions. The numbers above start moving from there.",
    ar: "اختار مادة واحدة وحل تلات أسئلة. الأرقام اللي فوق بتبدأ تتحرك من هنا.",
  },
];

/** Who they are becoming: the dream itself, said plainly. */
const DREAM_LINES: Bilingual[] = [
  {
    en: "Nobody sees the nights. Everyone will see the result.",
    ar: "محدش شايف الليالي. كله هيشوف النتيجة.",
  },
  {
    en: "{dream}. Say it again when the lecture gets long.",
    ar: "{dream}. قولها تاني لما المحاضرة تطول.",
  },
  {
    en: "The version of you who already got there is studying right now.",
    ar: "النسخة اللي وصلت خلاص بتذاكر دلوقتي.",
  },
  {
    en: "One day this page is a memory. Today it is a promise.",
    ar: "يوم من الأيام الصفحة دي هتبقى ذكرى. النهاردة هي وعد.",
  },
  {
    en: "{name}, the exam is a date. What you wrote at the top is a direction.",
    ar: "{name}، الامتحان تاريخ. واللي كتبته فوق ده اتجاه.",
  },
  {
    en: "Keep going, {name}. The white coat is on the other side of these questions.",
    ar: "كمّل يا {name}. البالطو على الناحية التانية من الأسئلة دي.",
  },
];

/** Fills the tokens in a line. A missing value drops the whole token, not the line. */
export function fillLine(template: string, input: FutureLineInput): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    switch (key) {
      case "name":
        return input.name;
      case "dream":
        return input.dream;
      case "streak":
        return String(input.streak);
      case "answered":
        return String(input.answered);
      case "accuracy":
        return input.accuracy === null ? "" : `${input.accuracy}%`;
      case "weakest":
        return input.weakest ?? "";
      default:
        return "";
    }
  });
}

function hasAllTokens(template: string, input: FutureLineInput): boolean {
  // "One more session and the streak is 0 tomorrow" is what a brand-new account
  // read before this: a line that counts something is only shown once there is
  // something to count.
  if (template.includes("{streak}") && input.streak <= 0) return false;
  if (template.includes("{answered}") && input.answered <= 0) return false;
  if (template.includes("{name}") && !input.name.trim()) return false;
  if (template.includes("{weakest}") && !input.weakest) return false;
  if (template.includes("{accuracy}") && input.accuracy === null) return false;
  if (template.includes("{dream}") && !input.dream.trim()) return false;
  return true;
}

/** A small stable hash, so the same student on the same day reads the same page. */
export function seedFrom(parts: Array<string | number>): number {
  const text = parts.join("|");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function pick(group: Bilingual[], input: FutureLineInput, offset: number, seed: number): Bilingual {
  const usable = group.filter((line) => hasAllTokens(line.en, input));
  const source = usable.length ? usable : group;
  return source[(seed + offset) % source.length];
}

/**
 * Three lines for the page: where they are, what to do next, who they are
 * becoming. The seed moves with the streak and the answer count, so the page
 * reads differently once the student has actually done the work.
 */
export function pickFutureLines(input: FutureLineInput, seed: number): Bilingual[] {
  return [
    pick(PROGRESS_LINES, input, 0, seed),
    pick(FOCUS_LINES, input, 7, seed),
    pick(DREAM_LINES, input, 13, seed),
  ];
}
