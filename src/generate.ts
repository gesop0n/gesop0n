import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createMockContributions, fetchContributions } from './github.ts';
import { renderContributionSvg } from './svg.ts';

async function main(): Promise<void> {
  const isMock = process.argv.includes('--mock');
  const username = process.env.GITHUB_USERNAME || process.env.USERNAME || 'gesop0n';
  const outDir = resolve(process.cwd(), 'assets');

  let data;
  if (isMock) {
    data = createMockContributions(username);
  } else {
    const token =
      process.env.PERSONAL_ACCESS_TOKEN ||
      process.env.GITHUB_TOKEN ||
      process.env.GH_TOKEN;

    if (!token) {
      throw new Error(
        'Missing GitHub token. Set PERSONAL_ACCESS_TOKEN, GITHUB_TOKEN, or GH_TOKEN (or pass --mock).',
      );
    }
    data = await fetchContributions(username, token);
  }

  await mkdir(outDir, { recursive: true });

  const darkSvg = renderContributionSvg(data, 'dark');
  const lightSvg = renderContributionSvg(data, 'light');

  const darkPath = resolve(outDir, 'contrib-dark.svg');
  const lightPath = resolve(outDir, 'contrib-light.svg');

  await Promise.all([
    writeFile(darkPath, darkSvg, 'utf8'),
    writeFile(lightPath, lightSvg, 'utf8'),
  ]);

  console.log(
    `Generated SVGs for @${data.username}: total=${data.totalContributions} (private=${data.restrictedContributionsCount}), streak=${data.longestStreak}d`,
  );
  console.log(`  - ${darkPath} (${(Buffer.byteLength(darkSvg) / 1024).toFixed(1)} KB)`);
  console.log(`  - ${lightPath} (${(Buffer.byteLength(lightSvg) / 1024).toFixed(1)} KB)`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
