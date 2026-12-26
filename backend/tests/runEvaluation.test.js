const fs = require('fs');
const path = require('path');
const { selectSampleSlice, parseIntStrict } = require('../scripts/runEvaluation');

describe('runEvaluation safe resume slicing (--start / --limit)', () => {
  const samplePath = path.join(__dirname, '../../pilot_data/sample_conversations.jsonl');
  const allSamples = fs
    .readFileSync(samplePath, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .map(JSON.parse);

  test('--start=138 --limit=162 selects exactly dataset records 139 through 300', () => {
    const start = parseIntStrict('138', 'start');
    const limit = parseIntStrict('162', 'limit');
    const res = selectSampleSlice(allSamples, { start, limit });

    expect(allSamples.length).toBe(300);
    expect(res.samples.length).toBe(162);
    expect(res.startIndex).toBe(138);
    expect(res.endIndex).toBe(299);
    expect(res.firstRecordNumber).toBe(139);
    expect(res.lastRecordNumber).toBe(300);
    expect(res.isSlice).toBe(true);
    expect(res.samples[0].conversation_id).toBe(allSamples[138].conversation_id);
    expect(res.samples[res.samples.length - 1].conversation_id).toBe(allSamples[299].conversation_id);
  });

  test('defaults to full dataset (records 1 through 300) with isSlice=false', () => {
    const res = selectSampleSlice(allSamples, { start: 0, limit: null });
    expect(res.samples.length).toBe(300);
    expect(res.startIndex).toBe(0);
    expect(res.endIndex).toBe(299);
    expect(res.firstRecordNumber).toBe(1);
    expect(res.lastRecordNumber).toBe(300);
    expect(res.isSlice).toBe(false);
  });

  test('start with no limit slices through end of dataset', () => {
    const res = selectSampleSlice(allSamples, { start: 290, limit: null });
    expect(res.samples.length).toBe(10);
    expect(res.firstRecordNumber).toBe(291);
    expect(res.lastRecordNumber).toBe(300);
    expect(res.isSlice).toBe(true);
  });

  test('limit extending past dataset end clamps cleanly without undefined entries', () => {
    const res = selectSampleSlice(allSamples, { start: 295, limit: 50 });
    expect(res.samples.length).toBe(5);
    expect(res.endIndex).toBe(299);
    expect(res.firstRecordNumber).toBe(296);
    expect(res.lastRecordNumber).toBe(300);
  });

  test('rejects invalid start and limit ranges', () => {
    expect(() => selectSampleSlice(allSamples, { start: -1, limit: 10 })).toThrow(/start/i);
    expect(() => selectSampleSlice(allSamples, { start: 300, limit: 10 })).toThrow(/start/i);
    expect(() => selectSampleSlice(allSamples, { start: 1.5, limit: 10 })).toThrow(/start/i);
    expect(() => selectSampleSlice(allSamples, { start: 0, limit: 0 })).toThrow(/limit/i);
    expect(() => selectSampleSlice(allSamples, { start: 0, limit: -5 })).toThrow(/limit/i);
    expect(() => parseIntStrict('abc', 'start')).toThrow(/integer/i);
    expect(() => parseIntStrict('12.5', 'limit')).toThrow(/integer/i);
  });
});
