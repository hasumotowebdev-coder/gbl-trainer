import fs from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import { runLogicTests } from './phase3.logic.mjs';
import { runProductionTests } from './phase4.logic.mjs';
import {runLearningTests} from './phase5.logic.mjs';
import {runSelectionTests} from './selection.logic.mjs';
import {runSeasonTests} from './phase6.logic.mjs';
import {runComboTests} from './combo.logic.mjs';
import {runTimeSettingsTests} from './time-settings.logic.mjs';

const fixture = JSON.parse(await fs.readFile(new URL('./fixtures/phase3-demo-moves.json', import.meta.url), 'utf8'));
const bundle = {};
for (const name of ['moves.json','moves_previous.json','changed_moves.json','release.json']) {
  bundle[name] = await fs.readFile(new URL('../app/data/' + name, import.meta.url), 'utf8');
}
const report = result => console.log(`${result.pass ? 'PASS' : 'FAIL'} ${result.name}${result.error ? ': ' + result.error : ''}`);
const results = [...await runLogicTests(fixture, report), ...await runProductionTests(bundle, bytes => webcrypto.subtle.digest('SHA-256', bytes), report), ...await runLearningTests(report), ...await runSelectionTests(report), ...await runSeasonTests(bundle,report)];
results.push(...await runComboTests(bundle,report));
results.push(...await runTimeSettingsTests(report));
if (results.some(result => !result.pass)) throw new Error('JavaScript tests failed');
