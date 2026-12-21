import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const pattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

function parseVersion(value) {
  const match = typeof value === 'string' && pattern.exec(value);
  if (!match) throw new Error('Invalid semantic version: ' + value);
  const prerelease = match[4]?.split('.') ?? [];
  if (prerelease.some(part => /^0\d+$/.test(part))) throw new Error('Invalid prerelease: ' + value);
  return { core: match.slice(1, 4).map(BigInt), prerelease };
}

// SemVer precedence ignores build metadata.
export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] > b.core[i] ? 1 : -1;
  }
  if (!a.prerelease.length || !b.prerelease.length) {
    return Number(!a.prerelease.length) - Number(!b.prerelease.length);
  }
  for (let i = 0; i < Math.max(a.prerelease.length, b.prerelease.length); i++) {
    const x = a.prerelease[i], y = b.prerelease[i];
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    if (x === y) continue;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn && yn) return BigInt(x) > BigInt(y) ? 1 : -1;
    if (xn !== yn) return xn ? -1 : 1;
    return x > y ? 1 : -1;
  }
  return 0;
}

export function shouldRelease(previous, current) {
  parseVersion(current);
  return previous === null || compareVersions(current, previous) > 0;
}

export function shouldReleaseManually(current, tagExists) {
  parseVersion(current);
  return !tagExists;
}

function main() {
  const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const current = JSON.parse(readFileSync('package.json', 'utf8')).version;
  if (process.env.MANUAL_RELEASE === 'true') {
    parseVersion(current);
    const tag = 'v' + current;
    const tagExists = git(['tag', '--list', tag]).split('\n').includes(tag);
    const release = shouldReleaseManually(current, tagExists);
    console.log('Manual release for ' + current + ': ' + (release ? 'unpublished' : 'tag already exists'));
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, 'release=' + release + '\nversion=' + current + '\n');
    }
    return;
  }
  const before = process.env.BEFORE_SHA;
  if (!before || !/^[a-f0-9]{40}$/.test(before)) throw new Error('BEFORE_SHA must be a full commit SHA');
  let previous = null;
  if (!/^0{40}$/.test(before)) {
    git(['cat-file', '-e', before + '^{commit}']);
    if (git(['ls-tree', '--name-only', before, '--', 'package.json'])) {
      previous = JSON.parse(git(['show', before + ':package.json'])).version;
      if (typeof previous !== 'string') throw new Error('Previous package.json has no version');
    }
  }
  const release = shouldRelease(previous, current);
  console.log('Package version: ' + (previous ?? '(new)') + ' -> ' + current + '. Release: ' + release);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, 'release=' + release + '\nversion=' + current + '\n');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

