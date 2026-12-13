# The Oracle of Alki

A West Seattle blog. Jekyll + the minima theme, hosted on Azure Static Web Apps (Free plan). Every push to `main` builds the site and deploys it (`.github/workflows/azure-static-web-apps.yml`). Until GitHub Pages is turned off, Pages also keeps serving the public site (without `/admin/`) at `cagesellchen.github.io/oracleofalki`.

- **Home** (`index.html`): the latest post in full.
- **Blog** (`blog.html`, served at `/blog`): every post, newest first. Posts live at `/blog/YYYY-MM-DD-slug` (the `permalink` in `_config.yml`), with no `.html`; `staticwebapp.config.json` sets `trailingSlash: never`, so Azure serves those URLs and redirects old `.html` ones.
- **Comments**: anyone can leave a name and a formatted comment under a post (`_includes/comments.html`), using the same rich-text editor as posts but without images (Toast UI, served publicly from `assets/toastui/`); it shows straight away. `/api/comments` (`api/comments.js`, `api/comment.js`) cleans the comment's HTML down to paragraphs, bold, italic, strikethrough, code, lists, quotes and `http`/`https` links, and the page applies the same allow-list again when showing comments (`_includes/comment-html.js`). It limits comments to 1000 visible characters and stores them in Azure Table Storage (tables `comments` and `commentmeta`, created automatically). It ignores bots that fill a hidden field and allows 5 comments per visitor per hour and 60 site-wide. Admins moderate on the **Comments** tab (`/admin/comments`), which lists comments by post and can delete them. At the top they can uncheck **Allow new comments** to stop new comments at once without redeploying. Existing comments stay visible, and posts say commenting is temporarily disabled. Comments only work on the Azure site, not the GitHub Pages copy.
- **Writing posts**: `/admin/` (not linked anywhere) requires signing in with a Microsoft account that has the `admin` role. Publishing calls `/api/publish` (`api/`), which checks the role again, validates the title and post, builds the file name itself, and commits it to `_posts/` as a GitHub App that can only write this repo's contents. The App's private key lives only in Azure's app settings, never in the repo or the browser. The push then redeploys the site. The **Posts** tab (`/admin/posts`) lists posts and can edit or delete one through `/api/posts` (`api/posts.js`, admins only), which works only on files in `_posts/`. **Edit** opens the post in the Create Post editor; saving changes only its title and text, keeping its date and URL so its comments stay attached. Saves and deletes send the version of the file that was loaded, so a post that has changed since is never overwritten or deleted. A deleted post's comments and images stay stored.
- **Post images**: the editor's image button uploads a photo to `/api/images` (`api/images.js`, `api/image.js`, admins only). It accepts JPEG, PNG, GIF and WebP up to 10 MB, judged by the file's bytes rather than its name (so never SVG), stores it under a random name in the public-read `images` container of the comments storage account, and inserts its URL into the post as Markdown. Comments can't include images.

Posts are Markdown files in `_posts/` named `YYYY-MM-DD-title.md`. Posts dated in the future don't appear until that date (on the next deploy).

## What's in the repo

- `staticwebapp.config.json`: only the `admin` role can open `/admin` or call `/api/*`, except that anyone can read and post comments (`GET`/`POST /api/comments`); signed-out visitors are sent to Microsoft sign-in; GitHub sign-in is turned off.
- `_config.azure.yml`: layered over `_config.yml` for the Azure build only. It serves the site from the root and includes `/admin/`, which `_config.yml` keeps off GitHub Pages.
- `api/`: the publish, comments and image upload functions (Node 22). Test it with `cd api && npm install && npm test`.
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
5. **Give the API comment and image storage**: storage account `oracleofalkicomments` needs a blob container named `images` with anonymous access level *Blob* (read individual images, no listing); this also requires *Allow Blob anonymous access* in the account's *Configuration*. Then, in the storage account, *Security + networking* → *Access keys* → copy a **Connection string**. Static Web App → *Environment variables* → add `COMMENTS_STORAGE_CONNECTION_STRING` with it.
6. **Make yourself admin**: Static Web App → *Role management* → *Invite* → provider *Microsoft Entra ID*, your Microsoft account's email, role `admin`. Open the invite link and sign in with that account.
7. **Turn off GitHub Pages** (repo Settings → Pages) once the Azure site works.

To rotate the storage key, regenerate it on the storage account and update `COMMENTS_STORAGE_CONNECTION_STRING`. To rotate the GitHub App key, generate a new one on the GitHub App, replace `GITHUB_APP_PRIVATE_KEY`, and delete the old key on GitHub.

## Launch checklist

1. Add `oracleofalki.com` under the Static Web App's *Custom domains* and set the DNS records it shows (free TLS is included).
2. Set `noindex: false` in `_config.yml` so search engines can find the site.

## Local preview

```sh
docker run --rm -p 4000:4000 -v "$PWD":/site -w /site ruby:3.3 \
  bash -c 'gem install -N github-pages && jekyll serve -H 0.0.0.0'
```
