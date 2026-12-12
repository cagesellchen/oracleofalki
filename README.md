# The Oracle of Alki

A West Seattle blog. Jekyll + the minima theme, built and hosted by GitHub Pages straight from `main` (no build workflow).

- **Home** (`index.html`): the latest post in full.
- **Blog** (`blog.html`): every post, newest first.
- **Comments**: [giscus](https://giscus.app), stored as GitHub Discussions in this repo. Commenters sign in with GitHub.
- **Writing posts**: [Pages CMS](https://app.pagescms.org/cagesellchen/oracleofalki) (configured by `.pages.yml`). `/admin` redirects there. Only people invited to the repo in Pages CMS can sign in.

Posts are Markdown files in `_posts/` named `YYYY-MM-DD-title.md`. Posts dated in the future don't appear until that date (on the next rebuild).

## Launch checklist

1. Point `oracleofalki.com` DNS at GitHub Pages, add the domain under Settings → Pages, and set `baseurl: ""` in `_config.yml`.
2. Set `noindex: false` in `_config.yml` so search engines can find the site.

## Local preview

```sh
docker run --rm -p 4000:4000 -v "$PWD":/site -w /site ruby:3.3 \
  bash -c 'gem install -N github-pages && jekyll serve -H 0.0.0.0'
```
