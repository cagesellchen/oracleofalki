# The Oracle of Alki

A West Seattle blog. Jekyll + the minima theme, hosted on Azure Static Web Apps (Free plan). Every push to `main` builds the site and deploys it (`.github/workflows/azure-static-web-apps.yml`). Until GitHub Pages is turned off, Pages also keeps serving the public site (without `/admin/`) at `cagesellchen.github.io/oracleofalki`.

- **Home** (`index.html`): the latest post in full.
- **Blog** (`blog.html`): every post, newest first.
- **Comments**: each post's comments are a GitHub issue in this repo titled `Comments: <post title>`. The post page shows them via GitHub's public API (`_includes/comments.html`); commenters need a GitHub account. Delete spam by deleting the comment on GitHub.
- **Writing posts**: `/admin/` (not linked anywhere) requires signing in with a Microsoft account that has the `admin` role. Publishing calls `/api/publish` (`api/`), which checks the role again, validates the title and post, builds the file name itself, and commits it to `_posts/` as a GitHub App that can only write this repo's contents. The App's private key lives only in Azure's app settings, never in the repo or the browser. The push then redeploys the site.

Posts are Markdown files in `_posts/` named `YYYY-MM-DD-title.md`. Posts dated in the future don't appear until that date (on the next deploy).

## What's in the repo

- `staticwebapp.config.json`: only the `admin` role can open `/admin` or call `/api/*`; signed-out visitors are sent to Microsoft sign-in; GitHub sign-in is turned off.
- `_config.azure.yml`: layered over `_config.yml` for the Azure build only. It serves the site from the root and includes `/admin/`, which `_config.yml` keeps off GitHub Pages.
- `api/`: the publish function (Node 22). Test it with `cd api && npm install && npm test`.
- `.github/workflows/azure-static-web-apps.yml`: builds with the same `github-pages` gem GitHub Pages used and deploys on pushes to `main` only (no pull request previews, so nothing but `main` ever runs with the deploy token).

## One-time setup (done by hand, in the portals)

1. **Create the GitHub App** (GitHub → Settings → Developer settings → GitHub Apps → New):
   - Homepage URL: the site's URL. Uncheck *Webhook → Active*.
   - Repository permissions: *Contents: Read and write* (nothing else).
   - *Where can this GitHub App be installed?* → Only on this account.
   - After creating it, note the **App ID**, then *Generate a private key* (downloads a `.pem`).
   - *Install App* → only select repositories → `oracleofalki`.
2. **Create the Static Web App** (Azure portal → Create a resource → Static Web App): plan **Free**, deployment source **Other** (so Azure doesn't add its own workflow or need access to your GitHub).
3. **Connect deployments**: in the Static Web App, *Manage deployment token* → copy it. In this repo, Settings → Secrets and variables → Actions → new secret `AZURE_STATIC_WEB_APPS_API_TOKEN` with that value. Then run the workflow (Actions → Deploy to Azure Static Web Apps → Run workflow) or push to `main`.
4. **Give the API the App's key**: Static Web App → *Environment variables* → add `GITHUB_APP_ID` (the App ID) and `GITHUB_APP_PRIVATE_KEY` (the whole `.pem` contents). Then delete the downloaded `.pem`.
5. **Make yourself admin**: Static Web App → *Role management* → *Invite* → provider *Microsoft Entra ID*, your Microsoft account's email, role `admin`. Open the invite link and sign in with that account.
6. **Turn off GitHub Pages** (repo Settings → Pages) once the Azure site works.

To rotate the key, generate a new one on the GitHub App, replace `GITHUB_APP_PRIVATE_KEY`, and delete the old key on GitHub.

## Launch checklist

1. Add `oracleofalki.com` under the Static Web App's *Custom domains* and set the DNS records it shows (free TLS is included).
2. Set `noindex: false` in `_config.yml` so search engines can find the site.

## Local preview

```sh
docker run --rm -p 4000:4000 -v "$PWD":/site -w /site ruby:3.3 \
  bash -c 'gem install -N github-pages && jekyll serve -H 0.0.0.0'
```
