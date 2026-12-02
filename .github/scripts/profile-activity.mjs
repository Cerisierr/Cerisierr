import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const login = 'Cerisierr';
const activityQuery = `
  query ($login: String!) {
    user(login: $login) {
      contributionsCollection {
        startedAt
        endedAt
        restrictedContributionsCount
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays { date weekday contributionCount contributionLevel }
          }
        }
      }
    }
  }`;
const repositoriesQuery = `
  query ($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(first: 50, after: $cursor, privacy: PUBLIC, ownerAffiliations: OWNER) {
        pageInfo { hasNextPage endCursor }
        nodes {
          isFork
          stargazerCount
          languages(first: 100, orderBy: {field: SIZE, direction: DESC}) {
            totalSize
            edges { size node { name } }
          }
        }
      }
    }
  }`;

async function github(query, variables = {}) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + process.env.GH_TOKEN,
      'Content-Type': 'application/json',
      'User-Agent': 'Cerisierr-profile-activity',
    },
    body: JSON.stringify({ query, variables: { login, ...variables } }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub GraphQL returned HTTP ${response.status}. Check the workflow's API token and rate limits.`);
  }
  const result = await response.json();
  if (result.errors?.length) {
    throw new Error('GitHub GraphQL: ' + result.errors.map(error => error.message).join('; '));
  }
  if (!result.data?.user) throw new Error(`GitHub GraphQL did not return the profile for ${login}.`);
  return result.data.user;
}

async function publicRepositories() {
  const result = [];
  let cursor = null;
  do {
    const { repositories } = await github(repositoriesQuery, { cursor });
    result.push(...repositories.nodes);
    cursor = repositories.pageInfo.hasNextPage ? repositories.pageInfo.endCursor : null;
  } while (cursor);
  return result;
}

const ink = '#ededed';
const muted = '#a1a1a6';
const accent = '#9b87f5';
const heatColors = {
  NONE: '#222227',
  FIRST_QUARTILE: '#40345e',
  SECOND_QUARTILE: '#624b96',
  THIRD_QUARTILE: '#8870cf',
  FOURTH_QUARTILE: '#bba8ff',
};
const languageColors = [accent, '#7fa5d6'];
const sans = 'Geist,Segoe UI,system-ui,sans-serif';
const mono = 'Geist Mono,Consolas,monospace';
const format = new Intl.NumberFormat('en-US');
const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
const period = new Intl.DateTimeFormat('en-US', {
  month: 'short', year: 'numeric', timeZone: 'UTC',
});
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const number = value => format.format(value);

function text(x, y, content, { size = 17, fill = ink, weight = 400, end = false, font = sans } = {}) {
  return `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${end ? 'end' : 'start'}">${escape(content)}</text>`;
}

function card({ w, h, pad }, title, subtitle, description, body, stackedSubtitle = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="title description">
  <title id="title">${escape(title)}</title>
  <desc id="description">${escape(description)}</desc>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="13" fill="#141416" stroke="#303037"/>
  <path d="M${pad} 32h12" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
  ${text(pad + 23, 40, title, { size: 25, weight: 600 })}
  ${text(stackedSubtitle ? pad : w - pad, stackedSubtitle ? 65 : 38, subtitle, { size: 15, fill: muted, end: !stackedSubtitle, font: mono })}
  ${body.join('\n  ')}
</svg>\n`;
}

function statsCard(activity, repos, size, mobile) {
  const { totalContributions } = activity.contributionCalendar;
  const metrics = [
    ['Contributions', totalContributions],
    ['Commits', activity.totalCommitContributions],
    ['Pull requests', activity.totalPullRequestContributions],
    ['Issues opened', activity.totalIssueContributions],
    ['Public repositories', repos.length],
    ['Stars received', repos.reduce((total, repo) => total + repo.stargazerCount, 0)],
  ];
  for (const [label, value] of metrics) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`GitHub did not return a valid count for ${label}.`);
    }
  }
  const columns = mobile ? 2 : 3;
  const { w, pad } = size;
  const h = mobile ? 290 : 225;
  const body = metrics.flatMap(([label, value], index) => {
    const x = pad + (index % columns) * (w - 2 * pad) / columns;
    const y = 92 + Math.floor(index / columns) * 65;
    return [
      text(x, y, number(value), { size: 32, weight: 600, fill: index === 0 ? accent : ink }),
      text(x, y + 23, label, { size: 16, fill: muted }),
    ];
  });
  body.push(text(pad, h - 17, 'Repository and star counts are current totals.', { size: 14, fill: muted }));
  return card({ ...size, h }, 'GitHub Stats', 'Past year', metrics.map(([label, value]) => `${label} ${number(value)}`).join(', '), body);
}

function calendarCard({ weeks, totalContributions }, size, mobile) {
  const { w, pad } = size;
  const days = weeks.flatMap(week => week.contributionDays).sort((a, b) => a.date.localeCompare(b.date));
  const start = new Date(days[0].date + 'T00:00:00Z');
  const finish = new Date(days.at(-1).date + 'T00:00:00Z');
  const dateRange = period.format(start) + ' – ' + period.format(finish);
  let active = 0;
  let current = 0;
  let longest = 0;
  for (const day of days) {
    current = day.contributionCount > 0 ? current + 1 : 0;
    active += Number(current > 0);
    longest = Math.max(longest, current);
  }

  const split = Math.ceil(weeks.length / 2);
  const bands = mobile ? [weeks.slice(0, split), weeks.slice(split)] : [weeks];
  const left = pad + (mobile ? 23 : 29);
  const pitch = Math.min(15, (w - pad - left) / bands[0].length);
  const cell = Math.floor(pitch - 2);
  const body = [];
  for (const [bandIndex, band] of bands.entries()) {
    const top = (mobile ? 94 : 74) + bandIndex * 126;
    let previousLabel = -40;
    for (const [column, week] of band.entries()) {
      const x = Math.round(left + column * pitch);
      const first = week.contributionDays.find(day => day.date.endsWith('-01'))
        ?? (column === 0 ? week.contributionDays[0] : undefined);
      const labelX = Math.min(x, w - pad - 28);
      if (first && labelX - previousLabel >= 29) {
        const date = new Date(first.date + 'T00:00:00Z');
        body.push(text(labelX, top, month.format(date), { size: 14, fill: muted }));
        previousLabel = labelX;
      }
      for (const day of week.contributionDays) {
        const y = top + 12 + day.weekday * 14;
        body.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${heatColors[day.contributionLevel]}"><title>${day.date} · ${day.contributionCount} contributions</title></rect>`);
      }
    }
    for (const [row, label] of [[1, 'M'], [3, 'W'], [5, 'F']]) {
      body.push(text(pad, top + 21 + row * 14, label, { size: 13, fill: muted }));
    }
  }

  const h = mobile ? 398 : 231;
  const footer = `${number(active)} active days · Longest streak: ${number(longest)} days`;
  body.push(text(pad, mobile ? 352 : 207, footer, { size: 16 }));
  const legendY = mobile ? 378 : 207;
  const legendX = w - pad - 117;
  body.push(text(legendX - 9, legendY, 'Less', { size: 14, fill: muted, end: true }));
  Object.values(heatColors).forEach((color, index) => {
    body.push(`<rect x="${legendX + index * 16}" y="${legendY - 11}" width="12" height="12" rx="2" fill="${color}"/>`);
  });
  body.push(text(w - pad, legendY, 'More', { size: 14, fill: muted, end: true }));
  return card({ ...size, h }, 'Contributions', dateRange, `${number(totalContributions)} contributions. ${footer}.`, body, mobile);
}

function languagesCard(repos, size, mobile) {
  const bytes = new Map();
  let total = 0;
  for (const repo of repos) {
    if (repo.isFork) continue;
    total += repo.languages.totalSize;
    for (const { size, node } of repo.languages.edges) {
      bytes.set(node.name, (bytes.get(node.name) ?? 0) + size);
    }
  }
  // Both existing layouts have two legend slots. Group overflow in the second.
  const entries = [...bytes].sort(([nameA, sizeA], [nameB, sizeB]) => sizeB - sizeA || nameA.localeCompare(nameB));
  if (entries.length > 2 || (entries.length === 2 && entries[0][1] + entries[1][1] < total)) {
    entries.length = 1;
  }
  const remaining = total - entries.reduce((sum, [, count]) => sum + count, 0);
  if (remaining > 0) entries.push(['Other', remaining]);

  const { w, pad } = size;
  const cols = mobile ? 1 : 2;
  const barY = mobile ? 86 : 62;
  const barW = w - 2 * pad;
  const h = mobile ? 231 : 177;
  const body = [
    `<clipPath id="bar"><rect x="${pad}" y="${barY}" width="${barW}" height="12" rx="6"/></clipPath>`,
    `<rect x="${pad}" y="${barY}" width="${barW}" height="12" rx="6" fill="#222227"/>`,
  ];
  let offset = pad;
  const description = [];
  for (const [index, [name, count]] of entries.entries()) {
    const share = count / total;
    const width = barW * share;
    const color = languageColors[index];
    body.push(`<rect x="${offset.toFixed(3)}" y="${barY}" width="${width.toFixed(3)}" height="12" fill="${color}" clip-path="url(#bar)"/>`);
    offset += width;
    const columnWidth = barW / cols;
    const x = pad + columnWidth * (index % cols);
    const y = barY + 44 + Math.floor(index / cols) * 30;
    const percentage = (share * 100).toFixed(1) + '%';
    body.push(`<circle cx="${x + 5}" cy="${y - 6}" r="5" fill="${color}"/>`);
    body.push(text(x + 17, y, name));
    body.push(text(x + columnWidth - (mobile ? 0 : 20), y, percentage, { end: true, font: mono }));
    description.push(name + ' ' + percentage);
  }
  if (!entries.length) body.push(text(pad, barY + 44, 'No classified code in public repositories.', { fill: muted }));
  body.push(text(pad, h - 18, 'Share of code bytes', { size: 14, fill: muted }));
  return card({ ...size, h }, 'Languages', 'Public, non-fork repositories', description.join(', ') || 'No classified code.', body, mobile);
}

export function writeCards(activity, repos, out = new URL('../../assets/activity/', import.meta.url)) {
  mkdirSync(out, { recursive: true });
  for (const [mobile, w, pad] of [[false, 840, 26], [true, 420, 20]]) {
    const size = { w, pad };
    const cards = {
      stats: statsCard(activity, repos, size, mobile),
      contributions: calendarCard(activity.contributionCalendar, size, mobile),
      languages: languagesCard(repos, size, mobile),
    };
    for (const [name, svg] of Object.entries(cards)) {
      writeFileSync(new URL(name + (mobile ? '-mobile' : '') + '.svg', out), svg);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.GH_TOKEN) throw new Error('GH_TOKEN is required to refresh the activity cards.');
  const [user, repos] = await Promise.all([github(activityQuery), publicRepositories()]);
  const activity = user.contributionsCollection;
  writeCards(activity, repos);
  // The calendar total already includes any anonymized contributions visible to the token.
  console.log(`GitHub contribution period ${activity.startedAt} to ${activity.endedAt}. `
    + `${activity.contributionCalendar.totalContributions} contributions, including ${activity.restrictedContributionsCount} anonymized.`);
}
