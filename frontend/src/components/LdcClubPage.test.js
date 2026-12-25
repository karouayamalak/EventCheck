import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ldcSource = fs.readFileSync(path.join(__dirname, 'LdcClubPage.jsx'), 'utf8');
const ldcCss = fs.readFileSync(path.join(__dirname, '../styles/ldc-club.css'), 'utf8');
const minimalSource = fs.readFileSync(path.join(__dirname, 'MinimalClubPage.jsx'), 'utf8');
const clubPageSource = fs.readFileSync(path.join(__dirname, 'ClubPage.jsx'), 'utf8');

function extractPathD(source, constName) {
  const re = new RegExp(`const ${constName} =\\s*'([^']+)'`);
  const match = source.match(re);
  assert.ok(match, `Expected ${constName} SVG path to exist`);
  return match[1];
}

function getXValues(pathD) {
  const tokens = pathD.match(/[MLC]|-?\d+(?:\.\d+)?/gi) || [];
  const xs = [];
  let idx = 0;
  let cmd = '';
  while (idx < tokens.length) {
    const t = tokens[idx];
    if (/^[MLC]$/i.test(t)) {
      cmd = t.toUpperCase();
      idx += 1;
      continue;
    }
    if (cmd === 'M' || cmd === 'L') {
      xs.push(Number(tokens[idx]));
      idx += 2;
    } else if (cmd === 'C') {
      xs.push(Number(tokens[idx]), Number(tokens[idx + 2]), Number(tokens[idx + 4]));
      idx += 6;
    } else {
      idx += 1;
    }
  }
  return xs;
}

test('LDC mobile road preserves winding left-to-right S-curve character', () => {
  const desktopD = extractPathD(ldcSource, 'DESKTOP_ROAD_D');
  const mobileD = extractPathD(ldcSource, 'MOBILE_ROAD_D');

  const mobileXs = getXValues(mobileD);
  const minX = Math.min(...mobileXs);
  const maxX = Math.max(...mobileXs);
  const span = maxX - minX;

  // Previously flattened to x=12..44 (span=32). Restored path sweeps across >60% of 420px viewBox.
  assert.ok(span >= 240, `Expected mobile road horizontal span >= 240px, got ${span}`);
  assert.ok(minX <= 100 && maxX >= 320, `Expected left-to-right sweep, got [${minX}, ${maxX}]`);

  // Desktop road path and scroll bus animation remain intact
  assert.ok(desktopD.includes('635 235') && desktopD.includes('360 795'));
  assert.ok(ldcSource.includes('getPointAtLength'));
  assert.ok(ldcCss.includes('overflow: hidden'));
});

test('MinimalClubPage renders clean white centered club page with safe logo validation', () => {
  assert.ok(minimalSource.includes("backgroundColor: '#ffffff'"));
  assert.ok(minimalSource.includes('validateClubLogoUrl'));
  assert.ok(minimalSource.includes('referrerPolicy="no-referrer"'));
});

test('ClubPage always renders bespoke pages for ldc, origo/toucan, nexus, and rasa/flame even if absent from backend', () => {
  const routerStart = clubPageSource.indexOf('const resolvedClub = getClubBySlug(clubSlug);');
  const minimalGuard = clubPageSource.indexOf('return <MinimalClubPage');
  assert.ok(routerStart >= 0 && minimalGuard > routerStart);

  const bespokeBlock = clubPageSource.slice(routerStart, minimalGuard);
  assert.equal(
    bespokeBlock.includes('if (!resolvedClub.isUnknownClub)'),
    false,
    'Bespoke club pages must not be blocked when backend directory omits the club'
  );
  assert.ok(
    bespokeBlock.includes('const bespokeClubProp = resolvedClub.isUnknownClub ? undefined : resolvedClub;'),
    'Missing backend clubs must pass undefined so bespoke pages fall back to original CLUBS metadata'
  );
  assert.ok(bespokeBlock.includes("normalized === 'ldc'") && bespokeBlock.includes('<LdcClubPage'));
  assert.ok(
    bespokeBlock.includes("normalized === 'toucan' || normalized === 'origo'") &&
      bespokeBlock.includes('<OrigoClubPage')
  );
  assert.ok(bespokeBlock.includes("normalized === 'nexus'") && bespokeBlock.includes('<NexusClubPage'));
  assert.ok(
    bespokeBlock.includes("normalized === 'flame' || normalized === 'rasa'") &&
      bespokeBlock.includes('<RasaClubPage')
  );
  assert.ok(clubPageSource.slice(minimalGuard).includes('return <MinimalClubPage'));
});
