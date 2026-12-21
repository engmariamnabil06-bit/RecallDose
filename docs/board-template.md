# The board video: what the template is

Two kinds of clip. Page 7 of the CVS lecture is the reference for kind 1 and is the output the generator is measured against.

## Kind 1: the explanation board

A vertical 390x693 frame, Arabic-first, that builds while it is narrated.

- **Phases.** Two. Phase 1 states the page's main claim in three steps; phase 2 does the same for the second idea. Each phase has one narration sentence, 12 to 24 words, and three steps.
- **Steps.** The first step of a phase is a title: a short Arabic heading with a one-line note. The other two are lines: one sentence each, at most 14 words, with an ink mark when it helps (underline for the key claim, arrow for a consequence, box for the mechanism).
- **What draws.** Text types on at about 22 ms a character. Ink marks land when the line finishes. A rendered video never shows a typing cursor.
- **Schematic.** When the page describes a process, a schematic builds in phase 2 instead of more text: boxes for the steps in order, arrows between them, one edge label for the enzyme or the drug that acts there, and inhibition bars where the page names a blocker. It reveals in order, over about two seconds, and stays to the end of the phase. Page 7 is the full version; the generator's first version draws a single ordered chain.
- **Figure.** When the page carries a real figure, the figure step takes its place: the crop from the page, the Arabic caption under it, "من المحاضرة، صفحة N" below that, and one line above it that points at the figure. No line, no figure. The caption says what the figure shows, never what the lecture says about it, and it is dropped if any element it names is not visible in the crop.
- **The question.** At the end of phase 1: one question with three options and a hint. The options stay on screen long enough to answer (currently 9 seconds: about 3 to read three options, 6 to commit), then the chosen option is marked and the feedback line lands. The feedback badge says the verdict; the sentence gives the reason and does not repeat the verdict word.
- **Text rules.** Arabic for everything except drug and receptor names, which stay Latin. No "ال" in front of a Latin word. Latin runs are isolated so punctuation cannot jump and numerals stay with their word. Long names use their short form on screen (ACE inhibitors, ARBs) while the voice keeps the long one.
- **Voice.** Egyptian Arabic through Edge (ar-EG-SalmaNeural), with Latin runs handed to an English voice. Every script passes the term table first.

## Kind 2: the interactive video

Not built. It stops at a set point, asks the student to answer or act, and only continues when the player resumes; and the anatomy itself moves, drawn into the same board rather than a stock animation behind text.

What the pipeline can do today: draw a static schematic and stop the video at the question with the options visible (kind 1 already does this in time).
What it cannot: an animated anatomical structure inside the board, and any true wait for input. The wait belongs to the player.

For the player to stop, the scene must expose the question as data, not only as frames: the current scene.json already carries `gate` (question, hint, options, correct id, feedback) and each phase carries `durationMs`, so a player can read the gate and pause at `phases[0].durationMs`. That is the marker to hand to the app owner.
