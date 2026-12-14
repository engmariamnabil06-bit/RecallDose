/**
 * Turning one card into a video file with a real voice in it.
 *
 * The device's own speech cannot be recorded: the Web Speech API plays to the
 * speaker and never enters the page, so a canvas capture made alongside it is
 * silent. The fix is to give the page an audio file instead. The server makes an
 * MP3, this module plays it through WebAudio into the same recording as the
 * canvas, and the result is one file with a picture and a voice.
 *
 * If there is no voice, the video is still made, silently, with a line on the
 * picture saying the voice is unavailable. A student gets a file either way.
 */

export type CardVideoInput = {
  caption: string;
  mnemonic?: string | null;
  credit?: string | null;
  plateUrl?: string | null;
  audioUrl?: string | null;
  silentNote?: string | null;
  subject?: string | null;
};

export type CardVideoResult = {
  blob: Blob;
  mimeType: string;
  hadAudio: boolean;
  seconds: number;
};

const WIDTH = 720;
const HEIGHT = 1280;

function wrap(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (context.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export async function recordCardVideo(input: CardVideoInput, options: { maxSeconds?: number } = {}): Promise<CardVideoResult> {
  const maxSeconds = options.maxSeconds ?? 20;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw the video.");

  const plate = input.plateUrl ? await loadImage(input.plateUrl) : null;

  let audio: HTMLAudioElement | null = null;
  let audioContext: AudioContext | null = null;
  let audioTracks: MediaStreamTrack[] = [];
  if (input.audioUrl) {
    try {
      const response = await fetch(input.audioUrl, { credentials: "include" });
      if (response.ok) {
        const blob = await response.blob();
        audio = new Audio(URL.createObjectURL(blob));
        audio.crossOrigin = "anonymous";
        audioContext = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const source = audioContext.createMediaElementSource(audio);
        const destination = audioContext.createMediaStreamDestination();
        source.connect(destination);
        audioTracks = destination.stream.getAudioTracks();
      }
    } catch {
      audio = null;
      audioTracks = [];
    }
  }

  const canvasStream = canvas.captureStream(30);
  const stream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
  const preferred = ["video/mp4;codecs=avc1,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus"];
  const mimeType = preferred.find((type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) ?? "";
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const finished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
  });

  const drawFrame = (progress: number) => {
    const gradient = context.createLinearGradient(0, 0, WIDTH, HEIGHT);
    gradient.addColorStop(0, "#17142d");
    gradient.addColorStop(1, "#0b0d1c");
    context.fillStyle = gradient;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    if (input.subject) {
      context.fillStyle = "#b7a0ff";
      context.font = "600 24px system-ui, sans-serif";
      context.fillText(input.subject.toUpperCase(), 48, 96);
    }

    const plateTop = 150;
    const plateHeight = 620;
    context.fillStyle = "#0a0b16";
    context.fillRect(40, plateTop, WIDTH - 80, plateHeight);
    if (plate) {
      const scale = Math.min((WIDTH - 80) / plate.width, plateHeight / plate.height);
      const width = plate.width * scale;
      const height = plate.height * scale;
      context.drawImage(plate, 40 + ((WIDTH - 80) - width) / 2, plateTop + (plateHeight - height) / 2, width, height);
    } else {
      context.fillStyle = "#8f8bb0";
      context.font = "26px system-ui, sans-serif";
      context.fillText("No plate on this card", 72, plateTop + plateHeight / 2);
    }

    context.fillStyle = "#ffffff";
    context.font = "700 40px system-ui, sans-serif";
    let y = plateTop + plateHeight + 74;
    for (const line of wrap(context, input.caption, WIDTH - 96).slice(0, 3)) {
      context.fillText(line, 48, y);
      y += 50;
    }

    if (input.mnemonic) {
      context.fillStyle = "#e6dcff";
      context.font = "italic 30px system-ui, sans-serif";
      for (const line of wrap(context, input.mnemonic, WIDTH - 96).slice(0, 2)) {
        context.fillText(line, 48, y + 10);
        y += 40;
      }
    }

    if (input.credit) {
      context.fillStyle = "#8f8bb0";
      context.font = "20px system-ui, sans-serif";
      let creditY = HEIGHT - 170;
      for (const line of wrap(context, input.credit, WIDTH - 96).slice(0, 3)) {
        context.fillText(line, 48, creditY);
        creditY += 26;
      }
    }

    if (!input.audioUrl && input.silentNote) {
      context.fillStyle = "#f7a5b4";
      context.font = "22px system-ui, sans-serif";
      context.fillText(input.silentNote, 48, HEIGHT - 60);
    }

    context.fillStyle = "#5c5a7a";
    context.fillRect(48, HEIGHT - 24, (WIDTH - 96) * Math.min(1, progress), 6);
  };

  recorder.start();
  const started = performance.now();
  let hadAudio = false;

  if (audio && audioContext) {
    try {
      await audioContext.resume();
      await audio.play();
      hadAudio = audioTracks.length > 0;
    } catch {
      hadAudio = false;
    }
  }

  const audioSeconds = audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
  const targetSeconds = Math.min(maxSeconds, Math.max(4, audioSeconds || 5));

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - started) / 1000;
      drawFrame(elapsed / targetSeconds);
      if (elapsed < targetSeconds) requestAnimationFrame(tick);
      else resolve();
    };
    tick();
  });

  recorder.stop();
  if (audio) audio.pause();
  if (audioContext) await audioContext.close().catch(() => undefined);
  const blob = await finished;
  return { blob, mimeType: recorder.mimeType || "video/webm", hadAudio, seconds: targetSeconds };
}
