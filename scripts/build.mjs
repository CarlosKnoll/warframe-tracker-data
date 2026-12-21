import { parseArgs } from 'node:util';
import path from 'node:path';
import { root, writeDataset } from './content.mjs';

const { values } = parseArgs({ options: {
  revision: { type: 'string', default: 'local' },
  'source-commit': { type: 'string' },
  out: { type: 'string', default: path.join(root, 'dist') }
} });
const manifest = await writeDataset(path.resolve(values.out), values.revision, values['source-commit'] ?? null);
console.log('Built schema v' + manifest.schemaVersion + ', revision ' + manifest.revision + '.');
