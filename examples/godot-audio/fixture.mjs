import { writeFile } from 'node:fs/promises';

// One second at 8 kHz, 100 ms per region. Flip only the right channel.
const frames = 8000;
const wav = Buffer.alloc(44 + frames * 4);
wav.write('RIFF');
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(8000, 24);
wav.writeUInt32LE(32000, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(wav.length - 44, 40);
for (let i = 0; i < frames; i++) {
  const left = i >= 7200 ? 0 : i % 16 < 8 ? 4096 : -4096;
  const flip = (i >= 800 && i < 1600) || (i >= 2700 && i < 3200);
  wav.writeInt16LE(left, 44 + i * 4);
  wav.writeInt16LE(flip ? -left : left, 46 + i * 4);
}
await writeFile(process.argv[2], wav, { flag: 'wx' });
