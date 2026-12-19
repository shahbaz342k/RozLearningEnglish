import { FileState, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import { alignmentResponseSchema } from '@/lib/alignment';
import { MAX_ALIGNMENT_AUDIO } from '@/lib/studio';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_AUDIO_BYTES = 20_000_000;
const MAX_LINES = 100;
const REQUEST_TIMEOUT_MS = 95_000;
const MODEL_TIMEOUT_MS = 35_000;
const SYSTEM_INSTRUCTION = `You are an audio-to-script alignment engine for an English-learning video tool.
You receive (1) a voiceover audio file and (2) a numbered script. The script is what appears on screen, line by line.
The voiceover is spoken in Hinglish: Hindi sentences spoken in Hindi (often transliterated in Roman script when you transcribe it) followed by their English translation, plus intro, outro, CTA and quiz pauses that may NOT appear in the script.
Your task: for EVERY script line, find the moment in the audio when that line is being spoken and return its start and end time in seconds.
Rules:
1. Match by meaning, not by exact spelling. A Devanagari line such as "रात के बारह बज रहे थे।" matches spoken "raat ke baarah baj rahe the". An English line matches the same English words.
2. Script lines are in order, and the audio follows the same order. Times must be strictly increasing and must never overlap.
3. If the speaker repeats a line, use the first complete occurrence that fits the order.
4. If a line is skipped in the audio, return start=null, end=null and found=false for it. Never invent a time.
5. Intro, outro, CTA and pause segments that are not in the script must not be assigned to any line. Report them in "unmatched_segments".
6. Times are in seconds with 1 decimal. start is when the first word begins, end is when the last word ends. Never exceed the audio duration.
7. Return ONLY valid JSON that follows the schema. No explanations.`;

const lineSchema = z.object({ id: z.number().int().min(1), text: z.string().trim().min(1).max(500) });
const requestSchema = z.object({
  audioDuration: z.coerce.number().finite().positive().max(MAX_ALIGNMENT_AUDIO),
  lines: z.array(lineSchema).min(1).max(MAX_LINES),
});

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    lines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          line_id: { type: Type.INTEGER },
          start: { type: Type.NUMBER, nullable: true },
          end: { type: Type.NUMBER, nullable: true },
          found: { type: Type.BOOLEAN },
          spoken_text: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ['line_id', 'start', 'end', 'found', 'spoken_text', 'confidence'],
      },
    },
    unmatched_segments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          start: { type: Type.NUMBER },
          end: { type: Type.NUMBER },
          note: { type: Type.STRING },
        },
        required: ['start', 'end', 'note'],
      },
    },
  },
  required: ['lines', 'unmatched_segments'],
};

const errorResponse = (message: string, status: number) => Response.json({ error: message }, { status });
const supportedTypes = new Set(['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/webm']);

function httpStatusOf(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidate = error as { status?: unknown; statusCode?: unknown; cause?: unknown };
  if (typeof candidate.status === 'number') return candidate.status;
  if (typeof candidate.statusCode === 'number') return candidate.statusCode;
  if (candidate.cause && typeof candidate.cause === 'object') {
    const cause = candidate.cause as { status?: unknown; statusCode?: unknown };
    if (typeof cause.status === 'number') return cause.status;
    if (typeof cause.statusCode === 'number') return cause.statusCode;
  }
  return undefined;
}

export async function POST(request: Request) {
  if (Number(request.headers.get('content-length')) > MAX_AUDIO_BYTES + 100_000) {
    return errorResponse('Audio file is too large. Choose a recording under 20 MB.', 413);
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return errorResponse('Add GEMINI_API_KEY to .env.local, then restart the app to enable auto-sync.', 503);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse('Invalid alignment request. Upload the audio again.', 400);
  }

  const audio = form.get('audio');
  const parsed = requestSchema.safeParse({
    audioDuration: form.get('audioDuration'),
    lines: (() => {
      try { return JSON.parse(String(form.get('lines'))); } catch { return null; }
    })(),
  });
  if (!parsed.success) {
    const duration = Number(form.get('audioDuration'));
    if (Number.isFinite(duration) && duration > MAX_ALIGNMENT_AUDIO) {
      return errorResponse('Auto-sync currently supports audio up to 2 minutes. Trim the recording and try again.', 422);
    }
    return errorResponse('Provide an audio file, duration, and between 1 and 100 non-empty script lines.', 400);
  }
  if (!(audio instanceof Blob) || !audio.size || audio.size > MAX_AUDIO_BYTES) {
    return errorResponse('Audio file is missing or larger than 20 MB.', audio instanceof Blob ? 413 : 400);
  }
  const mimeType = (audio.type || 'audio/mpeg').split(';', 1)[0].toLowerCase();
  if (!supportedTypes.has(mimeType)) {
    return errorResponse('Use an MP3, WAV, M4A or WebM audio recording.', 415);
  }
  const ids = parsed.data.lines.map((line) => line.id);
  if (new Set(ids).size !== ids.length) return errorResponse('Script line IDs must be unique.', 400);

  const deadline = AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
  const ai = new GoogleGenAI({
    apiKey: key,
    httpOptions: { retryOptions: { attempts: 1 } },
  });
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const models = [...new Set([model, 'gemini-4-hydrogen'])];
  let uploadedName: string | undefined;
  try {
    let uploaded = await ai.files.upload({
      file: audio,
      config: { mimeType, displayName: 'voiceover-alignment', abortSignal: deadline },
    });
    const fileName = uploaded.name;
    if (!fileName) throw new Error('Gemini did not return an audio file reference.');
    uploadedName = fileName;
    const fileReadyDeadline = Date.now() + 15_000;
    while (uploaded.state === FileState.PROCESSING && Date.now() < fileReadyDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      uploaded = await ai.files.get({ name: fileName, config: { abortSignal: deadline } });
    }
    if (uploaded.state === FileState.FAILED) {
      return errorResponse('Gemini could not process this audio file. Try another supported format.', 422);
    }
    if (uploaded.state === FileState.PROCESSING) {
      return errorResponse('Gemini is still processing this audio. Try again in a moment.', 504);
    }
    if (!uploaded.uri || !uploaded.mimeType) throw new Error('Gemini did not return an audio file reference.');
    const userMessage = `Audio duration: ${parsed.data.audioDuration} seconds.\n\nScript (line_id | text):\n${parsed.data.lines.map(({ id, text }) => `${id} | ${text}`).join('\n')}`;

    for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
      const currentModel = models[modelIndex];
      const modelDeadline = AbortSignal.any([deadline, AbortSignal.timeout(MODEL_TIMEOUT_MS)]);
      for (let attempt = 0; attempt < 2; attempt++) {
        let response;
        try {
          response = await ai.models.generateContent({
            model: currentModel,
            contents: [{
              role: 'user',
              parts: [
                { text: userMessage },
                { fileData: { fileUri: uploaded.uri, mimeType: uploaded.mimeType } },
              ],
            }],
            config: {
              systemInstruction: SYSTEM_INSTRUCTION,
              temperature: 0,
              responseMimeType: 'application/json',
              responseSchema,
              abortSignal: modelDeadline,
              ...(currentModel.startsWith('gemini-4-') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
              maxOutputTokens: 8192,
            },
          });
        } catch (error) {
          const status = httpStatusOf(error);
          if (deadline.aborted) throw error;
          if (modelDeadline.aborted) {
            console.warn('Gemini model alignment timed out; trying fallback if available.', { model: currentModel });
            if (modelIndex < models.length - 1) break;
            return errorResponse('Gemini took too long to align this recording. Try again with a shorter audio file.', 504);
          }
          if (modelIndex < models.length - 1 && (status === 500 || status === 502 || status === 503)) {
            console.warn('Gemini model temporarily unavailable; trying fallback model.', { status, model: currentModel });
            break;
          }
          throw error;
        }
        try {
          const result = alignmentResponseSchema.parse(JSON.parse(response.text || ''));
          return Response.json(result);
        } catch {
          if (attempt === 1) return errorResponse('Gemini returned invalid alignment data twice. Please try syncing again.', 502);
        }
      }
    }
    return errorResponse('Gemini could not align this recording. Please try again.', 502);
  } catch (error) {
    const status = httpStatusOf(error);
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    console.error('Gemini alignment request failed', { status: status ?? 'unknown', errorName });
    if (deadline.aborted) return errorResponse('Alignment timed out. Try again with a shorter recording.', 504);
    if (status === 429) return errorResponse('Gemini rate limit reached. Wait a moment, then try again.', 429);
    if (status === 401 || status === 403) return errorResponse('Gemini rejected the API key. Check GEMINI_API_KEY in .env.local.', 502);
    if (status === 400 || status === 415) return errorResponse('Gemini could not read this audio format. Try MP3, WAV, M4A or WebM.', 422);
    if (status === 404) return errorResponse('The configured Gemini model was not found. Check GEMINI_MODEL in .env.local.', 502);
    if (status === 408 || status === 504) return errorResponse('Gemini took too long to process this audio. Try again with a shorter recording.', 504);
    if (status === 500 || status === 502 || status === 503) {
      return errorResponse('Gemini is temporarily unavailable. Wait a moment and try syncing again.', 503);
    }
    return errorResponse('Could not align this recording. Check your connection and try again.', 502);
  } finally {
    if (uploadedName) {
      try {
        await ai.files.delete({
          name: uploadedName,
          config: { abortSignal: AbortSignal.timeout(2_000) },
        });
      } catch (cleanupError) {
        console.warn('Gemini uploaded-file cleanup failed; this does not affect the alignment result and the file will expire automatically.', {
          status: httpStatusOf(cleanupError) ?? 'unknown',
        });
      }
    }
  }
}
