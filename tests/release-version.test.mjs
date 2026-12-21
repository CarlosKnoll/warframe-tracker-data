import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, shouldRelease, shouldReleaseManually } from '../scripts/release-version.mjs';

test('manual publication requires an unpublished version', () => {
  assert.equal(shouldReleaseManually('1.0.0', false), true);
  assert.equal(shouldReleaseManually('1.0.0', true), false);
  assert.throws(() => shouldReleaseManually('invalid', false), /Invalid/);
});

test('only a version increase or initial version releases', () => {
  assert.equal(shouldRelease(null, '1.0.0'), true);
  assert.equal(shouldRelease('1.0.0', '1.0.1'), true);
  assert.equal(shouldRelease('1.9.9', '2.0.0'), true);
  assert.equal(shouldRelease('1.0.0', '1.0.0'), false);
  assert.equal(shouldRelease('2.0.0', '1.9.9'), false);
  assert.equal(shouldRelease('1.0.0+one', '1.0.0+two'), false);
});

test('semantic prerelease ordering follows SemVer precedence', () => {
  const versions = [
    '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta',
    '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11',
    '1.0.0-rc.1', '1.0.0'
  ];
  for (let i = 1; i < versions.length; i++) {
    assert.equal(compareVersions(versions[i], versions[i - 1]), 1);
    assert.equal(compareVersions(versions[i - 1], versions[i]), -1);
  }
});

test('invalid versions fail instead of publishing', () => {
  for (const value of ['1.0', '01.0.0', '1.0.0-01', 'invalid', null]) {
    assert.throws(() => shouldRelease(null, value), /Invalid/);
  }
});
