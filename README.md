# Vostlinx Release Branch

This repository hosts the official Vostlinx website: https://vostlinx.dekuan.org/.
Website source code and deployment are maintained on the `main` branch.

The `none` branch is a standalone release branch containing only this README.
It does not contain the website source code.

When creating a release, create a new tag with `none` as its target and upload
the macOS DMG as a release asset. GitHub will still provide automatically
generated source archives, but those archives will contain only this README.
Existing tags continue to reference their original commits.

Do not merge this branch into `main` or use it to deploy GitHub Pages.
