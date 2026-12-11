# Documentation

This documentation is built with [VuePress](https://vuepress.vuejs.org/) and the [VuePress Theme Hope](https://theme-hope.vuejs.press/) and published at [docs.ocelot.social](https://docs.ocelot.social). Its source is the Markdown files of this repository; the sidebar comes from [SUMMARY.md](/SUMMARY.md).

## Edit this Documentation

On [docs.ocelot.social](https://docs.ocelot.social), follow **Edit this page** at the bottom of a page. On GitHub, find the file through the [table of contents](https://github.com/Ocelot-Social-Community/Ocelot-Social/blob/master/SUMMARY.md) and click the **edit pencil** above the text.

**Preview** shows your changes before you commit them. When you are done, **Commit changes** creates a branch in your fork, and GitHub offers to open a pull request against our `master` branch. If it fixes one of our [open issues](https://github.com/Ocelot-Social-Community/Ocelot-Social/issues), mention its number in the pull request.

A new page also needs an entry in [SUMMARY.md](/SUMMARY.md), otherwise it does not show up in the sidebar.

### Markdown

The pages are [GitHub Flavored Markdown](https://github.github.com/gfm/), so they read the same on GitHub and on the website. Some quick examples:

#### Headlines

```markdown
# Main Headline
## Smaller Headlines
### Small Headlines
```

#### Code

~~~markdown
```bash
npm run docs:dev
```
~~~

The word after the opening backticks selects the syntax highlighting.

#### Links

```markdown
[Webapp](/webapp/README.md)
```

Link to other pages of this documentation with an absolute path from the repository root (`/webapp/README.md` rather than `../webapp/README.md`): it works on GitHub and on the website alike.

#### Hints

```markdown
::: tip
The seed data gives you users to log in with.
:::
```

`info`, `note`, `warning` and `danger` work the same way. GitHub shows the `:::` lines as plain text, so keep hints short and readable without the box.

## Screenshots and other Images

Commit images to the repository next to the page that uses them, or into [docu/gitbook/](https://github.com/Ocelot-Social-Community/Ocelot-Social/tree/master/docu/gitbook), and reference them with a path relative to the page. Use no other folder below `docu/`: the documentation image build leaves out `docu/` except `docu/gitbook/` (`.vuepress/Dockerfile.dockerignore`), so an image there breaks that build. From a page in the repository root:

```markdown
![UI Screenshot](docu/gitbook/screenshot.png)
```

From `webapp/README.md`, the same image is `../docu/gitbook/screenshot.png`.

Don't upload them to an image hoster: the picture would depend on a third party, and readers' browsers would contact it.

Take screenshots from a local instance with seed data, never from a live network. Even the seed data is not entirely fictional: some groups use real photos from third-party websites as avatars and images. Before committing a screenshot, check what it shows, and crop or blur real people, faces and third-party pictures.

To add an arrow or other markings, any image editor will do, e.g. Preview on macOS (**Tools** → **Annotate**), the Snipping Tool on Windows, or Flameshot or ksnip on Linux.

## Run this Documentation locally

```bash
# install VuePress and the theme
npm install

# serve the documentation with live reload
npm run docs:dev

# or build the static site into .vuepress/dist
npm run docs:build
```

The CI builds the documentation with Node 20. The [API reference](https://docs.ocelot.social/api/) is generated separately, with the backend's Node version (see `backend/.nvmrc`) and the backend's dependencies:

```bash
(cd backend && npm ci --ignore-scripts)
npm run docs:api
```

## Deploy this Documentation

Nothing to do by hand: every push to `master` runs the workflow [deploy-documentation.yml](https://github.com/Ocelot-Social-Community/Ocelot-Social/blob/master/.github/workflows/deploy-documentation.yml). It generates the API reference, builds the site and publishes it to the `gh-pages` branch, which GitHub Pages serves as [docs.ocelot.social](https://docs.ocelot.social). Pull requests that change Markdown files get their links checked and a test build.
