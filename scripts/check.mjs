import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

for (const dir of ['dist', 'scripts', 'tests']) {
  for (const file of readdirSync(dir, {recursive: true})) {
    if (/\.[cm]?js$/.test(file)) execFileSync(process.execPath, ['--check', dir + '/' + file], {stdio:'inherit'});
  }
}
