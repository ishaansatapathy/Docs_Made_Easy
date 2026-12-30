// All tests of the store once more, on a real Postgres.
import { spawnSync } from 'node:child_process';
const { status } = spawnSync(process.execPath, ['--import', './engine/node.mjs', '--no-warnings', '--test', 'test/*.test.ts'], { stdio: 'inherit', env: { ...process.env, TEST_DB: 'server' } });
process.exit(status ?? 1);
