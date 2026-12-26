import { describe, expect, it } from "vitest";
import { mergeWavBase64Chunks } from "./bulbul";

function makeWav(pcm: Buffer, sampleRate = 8000): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function toBase64(bytes: Buffer): string {
  return bytes.toString("base64");
}

describe("mergeWavBase64Chunks", () => {
  it("returns a single chunk unchanged", () => {
    const wav = toBase64(makeWav(Buffer.from([1, 2, 3, 4])));
    expect(mergeWavBase64Chunks([wav])).toBe(wav);
  });

  it("merges multiple WAV chunks into one valid WAV payload", () => {
    const pcmA = Buffer.from([1, 2, 3, 4, 5, 6]);
    const pcmB = Buffer.from([7, 8, 9, 10]);
    const pcmC = Buffer.from([11, 12]);
    const merged = Buffer.from(
      mergeWavBase64Chunks([
        toBase64(makeWav(pcmA)),
        toBase64(makeWav(pcmB)),
        toBase64(makeWav(pcmC)),
      ]),
      "base64"
    );

    expect(merged.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(merged.subarray(8, 12).toString("ascii")).toBe("WAVE");
    expect(merged.readUInt32LE(4)).toBe(merged.length - 8);
    expect(merged.subarray(36, 40).toString("ascii")).toBe("data");
    const dataSize = merged.readUInt32LE(40);
    expect(dataSize).toBe(pcmA.length + pcmB.length + pcmC.length);
    expect(merged.length).toBe(44 + dataSize);
    expect(merged.subarray(44)).toEqual(Buffer.concat([pcmA, pcmB, pcmC]));
  });

  it("concatenates decoded bytes for non-WAV payloads", () => {
    const a = Buffer.from("hello ");
    const b = Buffer.from("world");
    const merged = Buffer.from(
      mergeWavBase64Chunks([toBase64(a), toBase64(b)]),
      "base64"
    );
    expect(merged.toString("utf8")).toBe("hello world");
  });

  it("returns empty string for no chunks", () => {
    expect(mergeWavBase64Chunks([])).toBe("");
  });
});
