### Publish a container release

The `Publish container image` GitHub Actions workflow runs on version tags such as `v0.1.0`. It calls the existing Verify workflow before building and publishing `linux/amd64` and `linux/arm64` images to `ghcr.io/<repository-owner>/data-graph`. The tag must match `package.json`'s version. Registry authentication uses the repository's `GITHUB_TOKEN`; no Docker Hub credentials are needed.

Once this repository is on GitHub and the release checks pass, push the matching version tag:

```sh
git tag v0.1.0
git push origin v0.1.0
```

After the first publication, set the GHCR package visibility to **Public** if consumers should pull it without logging in. New container packages are private by default; public images allow anonymous pulls. See [GitHub's container registry documentation](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry). Verify the published version with `docker buildx imagetools inspect ghcr.io/signalsafesoftware/data-graph:0.1.0` before using it in another project.
