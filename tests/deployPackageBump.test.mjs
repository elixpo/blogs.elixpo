import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const hasBash = spawnSync('bash', ['--version'], { stdio: 'ignore' }).status === 0;

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(ROOT, relativePath), 'utf8'));
}

describe('deploy package version bump & CLI manifest alignment', () => {
  it('aligns @elixpo/lixblogs-cli package.json, package-lock.json, and CHANGELOG.md at 1.8.2', () => {
    const pkg = readJson('packages/lixblogs-cli/package.json');
    const lock = readJson('packages/lixblogs-cli/package-lock.json');
    const changelog = readFileSync(join(ROOT, 'packages/lixblogs-cli/CHANGELOG.md'), 'utf8');

    assert.equal(pkg.version, '1.8.2');
    assert.equal(lock.version, pkg.version);
    assert.equal(lock.packages?.['']?.version, pkg.version);
    assert.match(changelog, /^## 1\.8\.2$/m);
    assert.doesNotMatch(changelog, /^## Unreleased$/m);
  });

  it('deploy.sh checks published versions in a bounded loop for both packages', () => {
    const script = readFileSync(join(ROOT, 'deploy.sh'), 'utf8');
    assert.match(script, /package_version_published\(\)/);
    assert.match(script, /while package_version_published "\$package_name" "\$current_version"/);
    assert.match(script, /npm view "\$package_name@\$version" version --registry "\$registry"/);
  });

  it('keeps bumping until npm reports no published package for both CLI and lixeditor', { skip: !hasBash }, () => {
    const work = mkdtempSync(join(tmpdir(), 'lixblogs-bump-test-'));
    try {
      const binDir = join(work, 'bin');
      const cliDir = join(work, 'packages', 'lixblogs-cli');
      const editorDir = join(work, 'packages', 'lixeditor');
      mkdirSync(binDir, { recursive: true });
      mkdirSync(cliDir, { recursive: true });
      mkdirSync(editorDir, { recursive: true });

      const deployScript = readFileSync(join(ROOT, 'deploy.sh'), 'utf8');
      writeFileSync(join(work, 'deploy.sh'), deployScript, 'utf8');
      writeFileSync(join(work, 'package-lock.json'), JSON.stringify({
        name: 'lixblogs',
        version: '4.9.62',
        packages: {
          'packages/lixeditor': { version: '2.8.13' },
        },
      }, null, 2));
      writeFileSync(join(cliDir, 'package.json'), JSON.stringify({ name: '@elixpo/lixblogs-cli', version: '1.8.0' }, null, 2));
      writeFileSync(join(editorDir, 'package.json'), JSON.stringify({ name: '@elixpo/lixeditor', version: '2.8.13' }, null, 2));

      // Mock npm binary supporting `view` (simulating 1.8.0, 1.8.1, 2.8.13, 2.8.14 published)
      // and `version patch --no-git-tag-version`.
      const mockNpm = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const published = new Set([
  '@elixpo/lixblogs-cli@1.8.0',
  '@elixpo/lixblogs-cli@1.8.1',
  '@elixpo/lixeditor@2.8.13',
  '@elixpo/lixeditor@2.8.14',
]);
const latest = {
  '@elixpo/lixblogs-cli': '1.8.1',
  '@elixpo/lixeditor': '2.8.14',
};
if (args[0] === 'view') {
  const spec = args[1];
  if (spec.includes('@') && !spec.endsWith('/lixblogs-cli') && !spec.endsWith('/lixeditor')) {
    const at = spec.lastIndexOf('@');
    if (at > 0) {
      if (published.has(spec)) {
        process.stdout.write(spec.slice(at + 1) + '\\n');
        process.exit(0);
      }
      process.exit(1);
    }
  }
  if (latest[spec]) {
    process.stdout.write(latest[spec] + '\\n');
    process.exit(0);
  }
  process.exit(1);
}
if (args[0] === 'version') {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const [maj, min, pat] = pkg.version.split('.').map(Number);
  pkg.version = \`\${maj}.\${min}.\${pat + 1}\`;
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\\n');
  process.exit(0);
}
process.exit(1);
`;
      const npmPath = join(binDir, 'npm');
      writeFileSync(npmPath, mockNpm, 'utf8');
      chmodSync(npmPath, 0o755);

      const harness = `
set -euo pipefail
SCRIPT_DIR="${work}"
DRY_RUN=false
NO_BUMP=false
BUMP=patch
SELECT_LIXEDITOR=true
SELECT_CLI=true
run_in_dir() { local d="$1"; shift; (cd "$d" && "$@"); }
eval "$(sed -n '/^selected_package_dirs()/,/^package_artifact_dir()/p' "${work}/deploy.sh" | sed '$d')"
bump_selected_packages
`;
      const result = spawnSync('bash', ['-c', harness], {
        cwd: work,
        env: { ...process.env, PATH: `${binDir}:${process.env.PATH}` },
        encoding: 'utf8',
      });
      assert.equal(result.status, 0, result.stderr || result.stdout);

      const cliPkg = JSON.parse(readFileSync(join(cliDir, 'package.json'), 'utf8'));
      const editorPkg = JSON.parse(readFileSync(join(editorDir, 'package.json'), 'utf8'));
      const rootLock = JSON.parse(readFileSync(join(work, 'package-lock.json'), 'utf8'));

      assert.equal(cliPkg.version, '1.8.2');
      assert.equal(editorPkg.version, '2.8.15');
      assert.equal(rootLock.packages['packages/lixeditor'].version, '2.8.15');
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});
