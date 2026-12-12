# The Oracle of Alki

A West Seattle blog. Jekyll + the minima theme, built and hosted by GitHub Pages straight from `main` (no build workflow).

- **Home** (`index.html`): the latest post in full.
- **Blog** (`blog.html`): every post, newest first.
- **Comments**: each post's comments are a GitHub issue in this repo titled `Comments: <post title>`. The post page shows them via GitHub's public API (`_includes/comments.html`); commenters need a GitHub account. Delete spam by deleting the comment on GitHub.
- **Writing posts**: `/admin/` is a write form that opens GitHub's new-file editor with the post filled in. Only repo collaborators can commit, so that's the gate. To give someone access, add them under Settings → Collaborators.

Posts are Markdown files in `_posts/` named `YYYY-MM-DD-title.md`. Posts dated in the future don't appear until that date (on the next rebuild).

## Launch checklist

1. Point `oracleofalki.com` DNS at GitHub Pages, add the domain under Settings → Pages, and set `baseurl: ""` in `_config.yml`.
2. Set `noindex: false` in `_config.yml` so search engines can find the site.

## Local preview

```sh
docker run --rm -p 4000:4000 -v "$PWD":/site -w /site ruby:3.3 \
  bash -c 'gem install -N github-pages && jekyll serve -H 0.0.0.0'
```
