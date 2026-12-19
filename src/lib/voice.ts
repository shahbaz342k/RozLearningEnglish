import { AUDIO_RATE, MAX_VIDEO, clamp } from './studio';

export interface VoiceTrack {
  name: string;
  file: File;
  previewUrl: string;
  duration: number;
  pcm: Blob;
  waveform: number[];
}

// Only fixed-rate, mono PCM from the browser reaches the media encoder. No file
// names, codecs, metadata or third-party audio URLs are passed to FFmpeg.
export async function prepareVoice(file: File): Promise<VoiceTrack> {
  if (!file.size || file.size > 20_000_000) throw new Error('Choose a recording under 20 MB.');
  const offline = new OfflineAudioContext(1, 1, AUDIO_RATE);
  const buffer = await offline.decodeAudioData(await file.arrayBuffer()).catch(() => null);
  if (!buffer?.length) throw new Error('Could not read the recording. Try an MP3, WAV or M4A file.');
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const frames = Math.min(buffer.length, Math.ceil(MAX_VIDEO * AUDIO_RATE));
  const waveform = new Array(Math.min(600, Math.max(80, Math.ceil(frames / AUDIO_RATE * 5)))).fill(0);
  const pcm = new ArrayBuffer(frames * 2);
  const view = new DataView(pcm);
  for (let i = 0; i < frames; i++) {
    const sample = clamp((left[i] + right[i]) / 2, -1, 1);
    view.setInt16(i * 2, Math.round(sample * 32767), true);
    const bucket = Math.min(waveform.length - 1, Math.floor(i * waveform.length / frames));
    waveform[bucket] = Math.max(waveform[bucket], Math.abs(sample));
  }
  return { name: file.name, file, previewUrl: URL.createObjectURL(file), duration: buffer.duration, pcm: new Blob([pcm]), waveform };
}
