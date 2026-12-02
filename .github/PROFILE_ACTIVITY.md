# Profile activity cards

[Refresh profile activity](workflows/profile-activity.yml) runs at 00:17, 06:17, 12:17, and 18:17 UTC on the default branch. The workflow regenerates the six desktop and mobile SVGs and publishes a commit only when their contents change. The standard GitHub-hosted runner is free for this public repository.

With GitHub Actions enabled, open **Actions → Refresh profile activity → Run workflow** and select the default branch to refresh the cards manually. GitHub may disable scheduled runs after 60 days of inactivity on a public repository. Use **Enable workflow** in Actions to resume the schedule. [GitHub schedule documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## Tokens

GitHub provides `GITHUB_TOKEN` automatically. The workflow uses it for GraphQL reads and requests `contents: write` to publish SVG updates. If GraphQL reports insufficient access, add a fine-grained personal access token under **Settings → Secrets and variables → Actions** as `PROFILE_ACTIVITY_TOKEN`. Select Cerisierr as the resource owner and grant read access only to the public profile repository. The optional token is used for API queries. GitHub Actions still uses `GITHUB_TOKEN` to push.

## What the cards count

The statistics and heatmap share GitHub's default GraphQL `contributionsCollection` window. GitHub defines this rolling past-year window and returns the dates for the calendar. The workflow logs the collection boundaries and aggregate counts.

Enable **Contribution settings → Private contributions** on the GitHub profile to share anonymized private activity. When GitHub returns that activity, the calendar total and daily cells already include it. `restrictedContributionsCount` reports the anonymized portion. The separate commit, pull request, and issue counts are the values visible to the API token. GitHub does not provide a breakdown by type for anonymized activity. [GitHub contribution visibility settings](https://docs.github.com/en/account-and-profile/how-tos/contribution-settings/manage-visibility-settings-for-private-contributions-and-achievements) [GraphQL contribution fields](https://docs.github.com/en/graphql/reference/users#contributionscollection)

Repository and star counts are current public totals. The language cards use code bytes from public, non-fork repositories. When more than two languages are present, all but the largest are grouped under “Other” to preserve the card dimensions.

## Troubleshooting

If GitHub returns an API error or an invalid statistic, the workflow fails before publishing and the existing cards remain available. Check the latest Actions run and the SVGs on the default branch. If the branch already has the refreshed cards and the README still shows older figures, reload the page to rule out a cached image.
