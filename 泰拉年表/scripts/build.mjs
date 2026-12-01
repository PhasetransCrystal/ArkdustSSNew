// 合并 scripts/curated/part-*.json，生成 ../timeline-data.js
// 用法：node 泰拉年表/scripts/build.mjs
// 新增数据时：新建一份 part-xxx.json（结构同现有 part），重新运行本脚本。
// activities 中 done=true 的活动视为已统计，后续抓取时可据此跳过。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const curatedDir = path.join(here, 'curated');
const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw', 'prts-terra-timeline.json'), 'utf8'));

const FACTIONS = [
  ['rhodes', '罗德岛', 'org'], ['yan', '炎', 'region'], ['ursus', '乌萨斯', 'region'],
  ['victoria', '维多利亚', 'region'], ['kazimierz', '卡西米尔', 'region'], ['leithanien', '莱塔尼亚', 'region'],
  ['columbia', '哥伦比亚', 'region'], ['siracusa', '叙拉古', 'region'], ['laterano', '拉特兰', 'region'],
  ['kjerag', '谢拉格', 'region'], ['iberia', '伊比利亚', 'region'], ['aegir', '阿戈尔', 'region'],
  ['sargon', '萨尔贡', 'region'], ['minos', '米诺斯', 'region'], ['rim', '雷姆必拓', 'region'],
  ['bolivar', '玻利瓦尔', 'region'], ['kazdel', '卡兹戴尔', 'region'], ['higashi', '东国', 'region'],
  ['sami', '萨米', 'region'],
].map(([id, name, kind]) => ({ id, name, kind }));
const factionIds = new Set(FACTIONS.map(f => f.id));

const parts = fs.readdirSync(curatedDir).filter(f => /^part-.*\.json$/.test(f)).sort();
const activities = new Map();
const entries = [];
const conflicts = [];
const issues = [];
let excludedCount = 0;

for (const file of parts) {
  const part = JSON.parse(fs.readFileSync(path.join(curatedDir, file), 'utf8'));
  for (const a of part.activities) {
    const prev = activities.get(a.id);
    if (!prev) { activities.set(a.id, { ...a }); continue; }
    if (prev.type !== a.type || prev.url !== a.url) {
      conflicts.push(`${a.id}: ${prev.type} ${prev.url} <> ${a.type} ${a.url}（${file}）`);
      if (!prev.url && a.url) prev.url = a.url;
    }
    if (a.note && !prev.note.includes(a.note)) prev.note = [prev.note, a.note].filter(Boolean).join('；');
  }
  entries.push(...part.entries);
  excludedCount += part.excluded.length;
  issues.push(...part.issues.map(s => `[${file}] ${s}`));
}

const errors = [];
const ids = new Set();
for (const e of entries) {
  if (!factionIds.has(e.faction)) errors.push(`未知阵营 ${e.faction}：${e.id}`);
  if (!activities.has(e.activity)) errors.push(`未登记活动 ${e.activity}：${e.id}`);
  if (!(e.month >= 1 && e.month <= 12)) errors.push(`月份越界：${e.id}`);
  if (e.tags.includes('time-uncertain') && !e.placementNote) errors.push(`缺推定依据：${e.id}`);
  if (ids.has(e.id)) errors.push(`重复 id：${e.id}`);
  ids.add(e.id);
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

entries.sort((a, b) => a.year - b.year || a.month - b.month
  || FACTIONS.findIndex(f => f.id === a.faction) - FACTIONS.findIndex(f => f.id === b.faction));

const years = entries.map(e => e.year);
const data = {
  meta: {
    source: raw.source,
    fetchedAt: raw.fetchedAt,
    years: [Math.min(...years), Math.max(...years)],
    sample: false,
    builtAt: new Date().toISOString(),
    maintenance: '数据由 scripts/curated/part-*.json 经 scripts/build.mjs 合并生成，请勿直接编辑本文件。activities 中 done=true 的活动为已统计条目。',
  },
  factions: FACTIONS,
  tags: [
    { id: 'time-uncertain', label: '时间推定', desc: '原文未精确到月，月份为推定' },
    { id: 'time-range', label: '跨月区间', desc: '原文为跨月区间，放在主要月份' },
  ],
  activities: [...activities.values()].sort((a, b) => a.id.localeCompare(b.id, 'zh')),
  entries,
};

const out = `// 自动生成，请勿手改。来源与维护方式见 meta.maintenance\nwindow.TERRA_TIMELINE = ${JSON.stringify(data, null, 1)};\n`;
fs.writeFileSync(path.join(here, '..', 'timeline-data.js'), out, 'utf8');

console.log(`parts: ${parts.join(', ')}`);
console.log(`entries ${entries.length}, activities ${activities.size}, excluded ${excludedCount}`);
const perFaction = {};
for (const e of entries) perFaction[e.faction] = (perFaction[e.faction] || 0) + 1;
console.log('per faction:', FACTIONS.map(f => `${f.name}${perFaction[f.id] || 0}`).join(' '));
console.log('uncertain:', entries.filter(e => e.tags.includes('time-uncertain')).length);
if (conflicts.length) console.log('activity conflicts:\n' + conflicts.join('\n'));
