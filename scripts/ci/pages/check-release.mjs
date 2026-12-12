import { readFile } from 'node:fs/promises';

const output = await readFile(process.argv[2], 'utf8');
const releases = output.trim().split('\n').map(line => JSON.parse(line))
  .filter(record => record.type === 'pages-deploy-detailed');
const [release] = releases;
if (releases.length !== 1 || release.pages_project !== 'otherhours-atlas' ||
    release.environment !== 'production' || !process.env.CI_COMMIT_SHA ||
    release.deployment_trigger?.metadata?.commit_hash !== process.env.CI_COMMIT_SHA) {
  throw new Error('Cloudflare did not confirm this commit on the Atlas production project.');
}
console.log('Cloudflare Pages confirmed Atlas production commit', process.env.CI_COMMIT_SHA);
