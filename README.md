# The Oracle of Alki

A West Seattle blog. Jekyll + the minima theme, built and hosted by GitHub Pages straight from `main` (no build workflow).

- **Home** (`index.html`): the latest post in full.
- **Blog** (`blog.html`): every post, newest first.
- **Comments**: each post's comments are a GitHub issue in this repo titled `Comments: <post title>`. The post page shows them via GitHub's public API (`_includes/comments.html`); commenters need a GitHub account. Delete spam by deleting the comment on GitHub.
- **Writing posts**: `/admin/` (not linked anywhere) is password-locked. The password decrypts a GitHub token stored encrypted in `admin/key.json`, and the page publishes straight to `_posts/` through the GitHub API. Unlocking is remembered on that device until **Lock** is pressed.

## Admin setup (and changing the password)

1. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new): repository access *Only select repositories* → this repo, permission *Contents: Read and write*, longest expiration you're comfortable with.
2. Open `/admin/?setup`, paste the token, and choose a long passphrase. Repeat whenever the token expires or to change the password.

Because `admin/key.json` is public, the passphrase is the only thing protecting it from offline guessing, so make it long. The token can only edit this repo's files; revoke it on GitHub if the password leaks.

Posts are Markdown files in `_posts/` named `YYYY-MM-DD-title.md`. Posts dated in the future don't appear until that date (on the next rebuild).

## Launch checklist

1. Point `oracleofalki.com` DNS at GitHub Pages, add the domain under Settings → Pages, and set `baseurl: ""` in `_config.yml`.
2. Set `noindex: false` in `_config.yml` so search engines can find the site.

## Local preview

```sh
docker run --rm -p 4000:4000 -v "$PWD":/site -w /site ruby:3.3 \
  bash -c 'gem install -N github-pages && jekyll serve -H 0.0.0.0'
```
