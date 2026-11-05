import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const scanDirs = ['src/components', 'src/screens', 'src/hooks'];
const extensions = ['.ts', '.tsx'];
const patterns = [
  ['delay literal', /\.delay\(\s*\d/],
  ['withDelay literal', /withDelay\(\s*\d/],
  ['springify mentah', /\.springify\s*\(/],
];
const motionReference = /useReducedMotion|ReduceMotion|Reveal\b|RevealGroup|motion\/presets|from '.*\/motion'/;
const layoutProperty = /\b(width|height|top|left|right|bottom|margin\w*|padding\w*|gap|flexBasis|inset\w*)\s*:/;

function filesIn(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory()
      ? filesIn(path)
      : extensions.some((extension) => entry.endsWith(extension)) ? [path] : [];
  });
}

function animatedBodies(source) {
  const bodies = [];
  const matcher = /useAnimatedStyle\(\s*\(\s*\)\s*(?::[^)]*)?=>\s*(\(?[\{])/g;
  for (let match; (match = matcher.exec(source));) {
    const start = source.indexOf('{', match.index + match[0].length - 1);
    let depth = 0;
    let end = start;
    for (; start >= 0 && end < source.length; end += 1) {
      if (source[end] === '{') depth += 1;
      if (source[end] === '}' && --depth === 0) break;
    }
    if (start >= 0) bodies.push(source.slice(start, end + 1));
    matcher.lastIndex = end;
  }
  return bodies;
}

const violations = [];
for (const dir of scanDirs) {
  for (const path of filesIn(join(root, dir))) {
    const source = readFileSync(path, 'utf8');
    const codeLines = source.split('\n').map((line) => /^\s*(\/\/|\/\*|\*)/.test(line) ? '' : line);
    const file = relative(root, path).split(sep).join('/');
    codeLines.forEach((line, index) => patterns.forEach(([rule, pattern]) => {
      if (pattern.test(line)) violations.push(`${file}:${index + 1} ${rule}`);
    }));
    if (/withRepeat\s*\(/.test(source) && !motionReference.test(source)) {
      violations.push(`${file} withRepeat tanpa reduced-motion`);
    }
    if (/entering\s*=|layout\s*=/.test(source) && !motionReference.test(source)) {
      violations.push(`${file} entering/layout di luar Reveal atau preset motion`);
    }
    if (animatedBodies(source).some((body) => layoutProperty.test(body))) {
      violations.push(`${file} useAnimatedStyle menganimasikan properti layout`);
    }
  }
}

if (violations.length) {
  console.error(`Pelanggaran disiplin motion T7:\n${violations.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log('Motion T7: lulus.');
}
