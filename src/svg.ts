import type { ContributionData, ContributionWeek } from './github.ts';

export type ThemeMode = 'dark' | 'light';

const MONTH_ABBR = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

function fix(n: number): number {
  return Number(n.toFixed(2));
}

function point(x: number, y: number): string {
  return `${fix(x)},${fix(y)}`;
}

function pathEl(d: string, fill: string, attr = ''): string {
  return `<path d="${d}" fill="${fill}"${attr ? ` ${attr}` : ''}/>`;
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function computeHeightScale(weeks: ContributionWeek[]): number {
  const positives: number[] = [];
  for (const week of weeks) {
    for (const day of week.days) {
      if (day && day.count > 0) positives.push(day.count);
    }
  }
  if (positives.length === 0) return 12;
  positives.sort((a, b) => a - b);
  const p95Index = Math.min(positives.length - 1, Math.floor(positives.length * 0.95));
  return Math.max(12, positives[p95Index]);
}

function barHeight(count: number, scale: number): number {
  if (count <= 0) return 2.8;
  const normalized = Math.min(1, Math.pow(count / scale, 0.82));
  return 5.5 + normalized * 56.5;
}

function buildMonthLabels(
  weeks: ContributionWeek[],
  ox: number,
  oy: number,
  ux: number,
  uy: number,
  vx: number,
  vy: number,
  muted: string,
): string {
  const transitions: Array<{ weekIndex: number; label: string }> = [];
  let prevMonth = -1;

  for (let w = 0; w < weeks.length; w++) {
    const sampleDay = weeks[w].days.find((d) => d !== null);
    const dateStr = sampleDay?.date ?? weeks[w].firstDay;
    const monthNum = Number(dateStr.slice(5, 7)) - 1;
    if (Number.isNaN(monthNum) || monthNum < 0 || monthNum > 11) continue;
    if (monthNum !== prevMonth) {
      transitions.push({ weekIndex: w, label: MONTH_ABBR[monthNum] });
      prevMonth = monthNum;
    }
  }

  // Pick roughly bi-monthly labels with clean spacing so none collide.
  const chosen: Array<{ weekIndex: number; label: string }> = [];
  for (const item of transitions) {
    if (item.weekIndex < 1 || item.weekIndex > weeks.length - 3) continue;
    const last = chosen.at(-1);
    if (!last || item.weekIndex - last.weekIndex >= 7) {
      chosen.push(item);
    }
  }

  return chosen
    .map(({ weekIndex, label }) => {
      const w = weekIndex + 0.5;
      const x = fix(ox + ux * w + vx * 7);
      const y = fix(oy + uy * w + vy * 7);
      return `<path d="M${x},${y + 5}l-3,3" stroke="${muted}" opacity=".56"/><text x="${x - 5}" y="${y + 21}" text-anchor="middle">${label}</text>`;
    })
    .join('');
}

export function renderContributionSvg(data: ContributionData, mode: ThemeMode): string {
  const dark = mode === 'dark';
  const prefix = dark ? 'obs' : 'snw';
  const pick = <T,>(d: T, l: T): T => (dark ? d : l);

  const bg = pick('#09090B', '#FFFFFF');
  const fg = pick('#FAFAFA', '#09090B');
  const muted = pick('#A1A1AA', '#52525B');
  const [blue, ice, frost] = pick(
    ['#60A5FA', '#93C5FD', '#DBEAFE'] as const,
    ['#2563EB', '#0EA5E9', '#60A5FA'] as const,
  );
  const coral = '#F29F92';
  const gold = '#F7B977';
  const apricot = '#FDE1B6';

  const id = (name: string): string => `${prefix}-${name}`;
  const ref = (name: string): string => `url(#${id(name)})`;

  let defs = '';
  function gradient(
    name: string,
    stops: ReadonlyArray<readonly [number, string, number?]>,
    direction: 'r' | 'x' | 'y' = 'x',
  ): string {
    const tag = direction === 'r' ? 'radialGradient' : 'linearGradient';
    const axis =
      direction === 'r' ? '' : direction === 'x' ? ' x2="1" y2="0"' : ' x2="0" y2="1"';
    const body = stops
      .map(([at, color, opacity = 1]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${opacity}"/>`)
      .join('');
    defs += `<${tag} id="${id(name)}"${axis}>${body}</${tag}>`;
    return ref(name);
  }

  function haze(
    name: string,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    color: string,
    strength: number,
  ): string {
    const paint = gradient(
      name,
      [
        [0, color, strength],
        [0.58, color, fix(strength * 0.34)],
        [1, color, 0],
      ],
      'r',
    );
    return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${paint}"/>`;
  }

  // Soft Ambient Glow backdrop
  const backdrop =
    haze('g1', 500, 125, 340, 105, pick(coral, gold), pick(0.16, 0.16)) +
    haze('g2', 200, 105, 260, 90, pick(blue, ice), pick(0.12, 0.1)) +
    haze('g3', 710, 118, 220, 82, pick(blue, ice), pick(0.1, 0.08));

  // Shared 52x7 isometric lattice
  const weeks = data.weeks;
  const weekCount = weeks.length;
  const ux = 13.72;
  const uy = 0.87;
  const vx = -9.2;
  const vy = 8.38;
  const ox = 95.48;
  const oy = 121;

  const project = (w: number, d: number, z = 0): string =>
    point(ox + ux * w + vx * d, oy + uy * w + vy * d - z);

  const plate = `M${project(0, 0)}L${project(weekCount, 0)} ${project(weekCount, 7)} ${project(0, 7)}Z`;
  const base =
    [5, 3, 1]
      .map((offset, idx) =>
        pathEl(
          plate,
          pick('#000000', '#7493B7'),
          `opacity="${[0.06, 0.11, 0.18][idx]}" transform="translate(0 ${offset})"`,
        ),
      )
      .join('') +
    pathEl(
      plate,
      pick('#101116', '#E6EAF0'),
      `stroke="${pick('#262833', '#CFD6E0')}" stroke-width=".7"`,
    );

  const caps = pick(
    ['#272932', '#A44336', '#EB6638', '#F29F92', '#FDE1B6'] as const,
    ['#F1F3F7', '#FBD1C1', '#F29F92', '#EB6638', '#9E3324'] as const,
  );
  const face = pick(
    ['#1C1E26', '#802E26', '#BF462C', '#DE7560', '#F7B977'] as const,
    ['#E1E5ED', '#F3B5A5', '#E98273', '#D65029', '#AC3B28'] as const,
  );
  const shade = pick(
    ['#13151C', '#421925', '#712529', '#923E3A', '#AB5D4B'] as const,
    ['#C4CEDD', '#C98887', '#B0585A', '#A33928', '#601C27'] as const,
  );
  const foot = pick(
    ['#0F1016', '#371419', '#64211C', '#772E2C', '#98432F'] as const,
    ['#C5CFE0', '#D38E83', '#BA5650', '#A93420', '#651C17'] as const,
  );

  const faces = face.map((color, i) =>
    gradient(
      `face${i}`,
      [
        [0, caps[i]],
        [0.19, color],
        [0.46, color],
        [1, foot[i]],
      ],
      'y',
    ),
  );
  const sides = shade.map((color, i) =>
    gradient(
      `side${i}`,
      [
        [0, pick('#93C5FD', '#9DB3E3')],
        [0.18, color],
        [0.78, color],
        [1, pick('#1E1B29', '#876781')],
      ],
      'y',
    ),
  );
  const tops = caps.map((color, i) =>
    gradient(
      `top${i}`,
      [
        [0, pick(i ? apricot : '#3B4052', '#FFFFFF')],
        [0.29, color],
        [1, color],
      ],
      'y',
    ),
  );

  const heightScale = computeHeightScale(weeks);
  let blocks = '';

  for (let w = 0; w < weekCount; w++) {
    let weekSvg = '';
    for (let d = 0; d < 7; d++) {
      const day = weeks[w].days[d];
      const count = day?.count ?? 0;
      const level = day?.level ?? 0;
      const h = barHeight(count, heightScale);

      const a = w + 0.043;
      const b = d + 0.05;
      const c = w + 0.957;
      const e = d + 0.95;

      const A = project(a, b, h);
      const B = project(c, b, h);
      const C = project(c, e, h);
      const D = project(a, e, h);

      const leftFace = `M${D}L${C} ${project(c, e)} ${project(a, e)}Z`;
      const rightFace = `M${C}L${B} ${project(c, b)} ${project(c, e)}Z`;
      const topFace = `M${A}L${B} ${C} ${D}Z`;

      weekSvg +=
        pathEl(leftFace, faces[level]) +
        pathEl(rightFace, sides[level]) +
        pathEl(topFace, tops[level]);

      if (count > 0) {
        const rimColor = level >= 3 ? pick(frost, '#FFF7EC') : pick(apricot, '#FFFFFF');
        const rimOpacity = level >= 3 ? 0.85 : 0.42;
        weekSvg += pathEl(
          `M${D}L${A} ${B}`,
          'none',
          `stroke="${rimColor}" stroke-opacity="${rimOpacity}" stroke-width=".65"`,
        );
      }
    }

    // Inverse shears keep each column's base anchored while scaling along Y.
    const shear = fix(vy / vx);
    const yOffset = fix(oy + uy * (w + 0.5) - shear * (ox + ux * (w + 0.5)));
    const delay = fix(-7.35 + w * 0.095);
    blocks += `<g transform="matrix(1 ${shear} 0 1 0 ${yOffset})"><g class="${id('week')}" style="animation-delay:${delay}s"><g transform="matrix(1 ${-shear} 0 1 0 ${-yOffset})">${weekSvg}</g></g></g>`;
  }

  const labels = buildMonthLabels(weeks, ox, oy, ux, uy, vx, vy, muted);
  const legend = caps
    .map(
      (color, i) =>
        `<rect x="${697 + i * 14}" y="244" width="10" height="10" rx="1.6" fill="${color}" stroke="${muted}" stroke-opacity="${i === 0 ? 0.28 : 0}"/>`,
    )
    .join('');

  const safeUser = escapeXml(data.username);
  const totalFormatted = data.totalContributions.toLocaleString('en-US');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 280" width="840" height="280" role="img" aria-labelledby="${id('title')}">`,
    `<title id="${id('title')}">@${safeUser} · ${totalFormatted} contributions in the last year · longest streak ${data.longestStreak} days</title>`,
    `<style>`,
    `@keyframes ${id('lift')}{0%,30%,100%{transform:scaleY(1)}14%{transform:scaleY(1.072)}}`,
    `.${id('week')}{transform-origin:0 0;animation:${id('lift')} 8s ease-in-out infinite}`,
    `@media (prefers-reduced-motion:reduce){.${id('week')}{animation:none}}`,
    `</style>`,
    `<defs>${defs}</defs>`,
    `<rect width="840" height="280" fill="${bg}"/>`,
    backdrop,
    base,
    blocks,
    `<path fill="none" stroke="${fg}" stroke-opacity="${pick(0.44, 0.42)}" d="M12.5 22V12.5H22M818 12.5H827.5V22M12.5 258V267.5H22M818 267.5H827.5V258"/>`,
    `<g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" fill="${fg}">`,
    `<circle cx="36" cy="32" r="4" fill="${coral}"/>`,
    `<text x="49" y="37" font-size="15" font-weight="600">@${safeUser}</text>`,
    `<g text-anchor="end">`,
    `<g font-size="9.5" letter-spacing="1.2" fill="${muted}"><text x="715" y="24">TOTAL</text><text x="805" y="24">STREAK</text></g>`,
    `<g font-size="17" font-weight="600"><text x="715" y="44">${totalFormatted}</text><text x="805" y="44" fill="${pick(ice, blue)}">${data.longestStreak}d</text></g>`,
    `</g>`,
    `<g font-size="10.5" letter-spacing="1.1" fill="${muted}">${labels}</g>`,
    `<g transform="translate(0 8)" font-size="10" letter-spacing=".8" fill="${muted}"><text x="687" y="253" text-anchor="end">LESS</text>${legend}<text x="774" y="253">MORE</text></g>`,
    `</g>`,
    `</svg>`,
    '',
  ].join('\n');
}
