import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const panelPath = path.join(__dirname, 'TicketReservationPanel.jsx');
const source = fs.readFileSync(panelPath, 'utf8');

test('TicketReservationPanel TEAM branch does not reference displayTicket before initialization', () => {
  const teamStart = source.indexOf('if (isTeamEvent)');
  const displayDecl = source.indexOf('const displayTicket =');
  assert.ok(teamStart >= 0, 'Expected isTeamEvent branch to exist');
  assert.ok(displayDecl > teamStart, 'Expected displayTicket declaration after isTeamEvent guard');

  const teamBlock = source.slice(teamStart, displayDecl);
  assert.equal(
    teamBlock.includes('displayTicket'),
    false,
    'TEAM event branch must not reference displayTicket before declaration'
  );
  assert.equal(
    teamBlock.includes('EventRegistrationFormPanel'),
    false,
    'TEAM event branch must not render ticket-scoped EventRegistrationFormPanel (handled in TeamsPage)'
  );
  assert.equal(
    teamBlock.includes('Open Team Workspace'),
    true,
    'TEAM event branch must direct participants to the Team Workspace'
  );
});

test('TicketReservationPanel retains individual reservation and post-reservation form workflows', () => {
  const displayDecl = source.indexOf('const displayTicket =');
  const individualSection = source.slice(displayDecl);

  assert.equal(
    individualSection.includes('Reserve Free Individual Pass'),
    true,
    'Individual event reservation form must remain present'
  );
  assert.equal(
    individualSection.includes('EventRegistrationFormPanel'),
    true,
    'Individual post-reservation registration form must remain available'
  );
  assert.equal(
    individualSection.includes("displayTicket.status === 'VALID' && displayTicket.id"),
    true,
    'Individual registration form must remain gated to a valid reserved ticket'
  );
});
