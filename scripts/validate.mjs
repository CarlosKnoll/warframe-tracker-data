import { loadDataset, makeManifest } from './content.mjs';

const { catalog, rewards } = loadDataset();
makeManifest('local');
console.log('Validated ' + catalog.tasks.length + ' tasks and ' + Object.keys(rewards.rewards).length + ' reward definitions.');
