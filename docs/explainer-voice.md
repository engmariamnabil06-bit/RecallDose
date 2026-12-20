# The narration voice: what a paid choice has to satisfy

Written 20 Dec 2026, after the free route was closed. This is the framing for
when a voice service is chosen with a budget, not a recommendation.

## What the video needs from a voice

- Natural Egyptian Arabic that a medical student would accept as a teacher, not a
  synthesiser. Three neural voices and one cloned voice have been rejected by ear.
- Callable from the server, per request, with a key held server-side. Nothing that
  needs a person in the loop, and nothing that needs the student to install
  anything.
- Correct on English drug names inside an Arabic sentence. This is where every
  free engine failed: ACEIs/ARBs and Digoxin came back as different words.
  Any candidate must be tested with a drug-name line before it is accepted, not
  only with a plain sentence.
- One video per lecture, not per student: about 600 characters of narration and
  six calls for a 1:20 video. Cost per lecture, not per request.

## Why the free route is closed

- Edge/Azure neural voices: rejected by ear, accent aside.
- XTTS-v2 on a free Hugging Face Space: runs anonymously, 23-39 s per line, but
  about one word in six is wrong and sometimes changes meaning ("تقليل الوفيات"
  came back as "اللوفيات"). Normalising the reference, the Space's cleanup switch,
  and Arabic-letter drug names did not change it; a pristine synthetic reference
  failed the same way, so the model is the limit, not the reference.
- Chatterbox Multilingual: the model that might have been good enough needs more
  memory than this machine has (1.9 GB, no swap) and died on load.
- MMS-TTS Arabic: fits on CPU, runs at ~1.6x real time, but the same class of word
  errors plus wrong vowel endings, and monotone.

## What a paid choice costs, roughly

Per video, at 600-900 characters of narration:

| Route | What it is | Cost shape | Notes |
| --- | --- | --- | --- |
| ElevenLabs | natural, Arabic supported, API | per character on a paid plan | free plan has no commercial licence, so a product needs the paid tier |
| Gemini TTS | natural, pay per use | pay-as-you-go, billing must be enabled | 403 on this project's key today, so it needs enabling first |
| Azure DragonHD | better Arabic than the free-tier voices | paid tier per character | the free F0 voices are the ones already rejected |
| Self-hosted XTTS/Chatterbox on a GPU | free weights, our own box | GPU rental or a bigger machine | Chatterbox quality unknown on Arabic at this size |

The exact per-video figure depends on the provider's current rate and must be
read off their pricing page at decision time; nothing here is quoted as a price.

## The acceptance test to run on any candidate

The three lines below, synthesised, then judged two ways: transcribed and compared
to the text, and listened to by Mariam. A candidate that fails the drug-name line
is out regardless of how good the plain sentence sounds.

1. أهداف العلاج على المدى الطويل: منع تغير شكل عضلة القلب، وتقليل الوفيات.
2. حبوب الديجوكسين بتقلل الأعراض، وبس. مش بتقلل الوفيات.
3. الـ ACEIs والـ ARBs بيقللوا الوفيات في فشل القلب المزمن.

## The alternative that costs nothing

She records the narration herself. The timestamped script already exists for both
CVS clips, so a recording at those timings drops onto the same boards. That route
needs no service, no key and no per-video cost, and it is the only one that gives
her voice exactly.
