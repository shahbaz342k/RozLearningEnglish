import { AUDIO_RATE, MAX_VIDEO, clamp } from './studio';

export interface VoiceTrack {
  name: string;
  file: File;
  previewUrl: string;
  duration: number;
  pcm: Blob;
  waveform: number[];
  enhanced: boolean;
}

function wavFromPcm(pcm: ArrayBuffer) {
  const wav = new ArrayBuffer(44 + pcm.byteLength);
  const view = new DataView(wav);
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, wav.byteLength - 8, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, AUDIO_RATE, true);
  view.setUint32(28, AUDIO_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, pcm.byteLength, true);
  new Uint8Array(wav, 44).set(new Uint8Array(pcm));
  return new Blob([wav], { type: 'audio/wav' });
}

// Only fixed-rate, mono PCM from the browser reaches the media encoder. No file
// names, codecs, metadata or third-party audio URLs are passed to FFmpeg.
export async function prepareVoice(file: File, options: { enhance?: boolean } = {}): Promise<VoiceTrack> {
  if (!file.size || file.size > 20_000_000) throw new Error('Choose a recording under 20 MB.');
  const offline = new OfflineAudioContext(1, 1, AUDIO_RATE);
  const decoded = await offline.decodeAudioData(await file.arrayBuffer()).catch(() => null);
  if (!decoded?.length) throw new Error('Could not read the recording. Try an MP3, WAV or M4A file.');
  let buffer = decoded;
  if (options.enhance) {
    const processor = new OfflineAudioContext(1, Math.ceil(decoded.duration * AUDIO_RATE), AUDIO_RATE);
    const source = processor.createBufferSource();
    const highPass = processor.createBiquadFilter();
    const compressor = processor.createDynamicsCompressor();
    source.buffer = decoded;
    highPass.type = 'highpass';
    highPass.frequency.value = 75;
    compressor.threshold.value = -22;
    compressor.knee.value = 18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.22;
    source.connect(highPass);
    highPass.connect(compressor);
    compressor.connect(processor.destination);
    source.start();
    buffer = await processor.startRendering();
  }
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const frames = Math.min(buffer.length, Math.ceil(MAX_VIDEO * AUDIO_RATE));
  const sampleAt = (index: number) => options.enhance ? left[index] : (left[index] + right[index]) / 2;
  let gain = 1;
  if (options.enhance) {
    let peak = 0;
    for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(sampleAt(i)));
    if (peak > 0) gain = Math.min(3, 0.9 / peak);
  }
  const waveform = new Array(Math.min(600, Math.max(80, Math.ceil(frames / AUDIO_RATE * 5)))).fill(0);
  const pcm = new ArrayBuffer(frames * 2);
  const view = new DataView(pcm);
  for (let i = 0; i < frames; i++) {
    const sample = clamp(sampleAt(i) * gain, -1, 1);
    view.setInt16(i * 2, Math.round(sample * 32767), true);
    const bucket = Math.min(waveform.length - 1, Math.floor(i * waveform.length / frames));
    waveform[bucket] = Math.max(waveform[bucket], Math.abs(sample));
  }
  const previewFile = options.enhance ? wavFromPcm(pcm) : file;
  return {
    name: file.name,
    file,
    previewUrl: URL.createObjectURL(previewFile),
    duration: decoded.duration,
    pcm: new Blob([pcm]),
    waveform,
    enhanced: !!options.enhance,
  };
}
