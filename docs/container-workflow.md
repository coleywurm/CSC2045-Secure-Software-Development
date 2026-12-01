# Container workflow — Phase5

## Current status

Docker Engine is installed/running on Fedora; the student reported a successful disposable hello-world check. The project Dockerfile, Compose configuration and build-context allowlist are prepared. Offline Compose parsing and targeted isolation/binding assertions pass; native syntax/lint/all42 unit cases still pass. **The student reports that the Fedora test-image build/run command completed with 42 passes and 0 failures.** The student also supplied successful Fedora app-build/start output, healthy Compose status with loopback-only publication, and non-root user/runtime checks; both browser endpoints were confirmed. Cleanup was also verified: Compose removed the app container and project network, and `docker compose ps -a` showed no remaining project containers. Ubuntu Docker is now installed, and the student reports its test-image build/run also completed with42 passes and0 failures. Ubuntu app runtime is also verified by student-supplied HTTP responses and container inspection output; The student also confirms Ubuntu's post-cleanup project container list is empty. The current stateless foundation has passed the Phase5 host/build/test/runtime/cleanup checks on both supported hosts; database storage isolation remains a required feature-level gate when SQLite is introduced.

The student runs privileged Docker commands interactively with sudo; no password is shared with the assistant, and no docker-group membership or network Docker API access has been granted. Review Dockerfiles/Compose definitions before running them with this privileged daemon.

## What the files do

Dockerfile is the build recipe. It uses the official node:24.22.3-bookworm-slim multi-platform index pinned to sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530. The registry manifest was checked and includes Linuxamd64 andarm64. Both current hosts are x86_64. A tag plus digest fixes the base contents; updates require a deliberate digest/version review.

The image userspace is DebianBookworm while the host can be Fedora or Ubuntu: Linux containers share the host kernel, not the host's complete filesystem. This is consistent with running the application on the required Ubuntu host, but should not be misreported as an Ubuntu image.

The test target installs locked development dependencies and runs npm run check. The app target installs only production dependencies and runs the actual Node server. Both inherit USERnode; package installation and application/test execution occur as that non-root image user after preparing the work directory.

.dockerignore allowlists only package/lock/config/source/test files needed by those targets. Host node_modules, .env, .git, docs, databases and keys are excluded. Docker still sends its build recipe as required to perform the build. Maintain the allowlist deliberately as the application gains assets. No host source directory is mounted at runtime.

compose.yaml describes separate app and test services under pcc-signage-dev. Runtime containers have read-only root filesystems, limited temporary storage/processes/memory/CPU, dropped capabilities and no-new-privileges. These reduce risk but are not a complete hostile-code security boundary. Restrictions may need explicitly reviewed adjustments when real database/media features arrive.

The test container has no runtime network or published ports. Building images still needs network access to download the base and npm packages. Test and app have separate containers and per-container disposable `/tmp` storage; neither mounts host data or shared storage. There is no database or real application data at this stage. When SQLite is introduced, add separate test/demo database paths/storage and persistence/reset checks before claiming database isolation or restart persistence.

The app listens on0.0.0.0 inside its container so Docker can reach it, but Compose publishes it ONLY on host127.0.0.1:3080. Container3000 and host3080 are different ports. This does not replace WebStorm's existing local3000 server or publish a service on the campus network. EXPOSE alone does not publish a host port.

## First check — build and run tests on Fedora

Run from Fedora Konsole, not the Ubuntu SSH terminal:

```bash
cd ~/Projects/CSC2045-Secure-Software-Development
sudo docker compose --profile test run --build --rm --no-deps test
```

The first build may take several minutes. Expected result: syntax/lint pass,42 unit tests pass,0 fail, and the command returns successfully. The disposable test container is removed; local images/build cache remain. A successful local native test run is not a substitute for this container check. Report errors rather than weakening security settings blindly.

## After the container test succeeds

Build/start the app (separate step):

```bash
sudo docker compose up --build -d app
sudo docker compose ps
```

Browse http://127.0.0.1:3080/ and its /health/live endpoint on Fedora. This is still the foundation message, not finished signage. The health check verifies liveness, not application readiness/security.

Optional explicit verification, after build:

```bash
sudo docker compose exec app id
sudo docker compose exec app node --version
sudo docker compose exec app npm --version
```

Expected image user: non-root node (normallyuid1000). Expected Node24.22.3 and compatible pinned npm11 baseline must be observed rather than assumed from the tag.

## Stop and cleanup

```bash
sudo docker compose down
```

This stops/removes this Compose project's service containers and network, not unrelated Docker/Podman workloads. No named volumes are defined yet. It does not remove local images/build cache. Do not run broad docker system prune or volume deletion commands as routine cleanup.

Docker Engine was started manually on Fedora and is not enabled for automatic boot startup. After a workstation reboot it may need sudo systemctl start docker again. There is no application restart policy or production deployment here.

## Ubuntu and firewall constraints

Ubuntu install/build/run verification was completed using its official apt repository, as recorded below. Do not use FedoraDNF commands on Ubuntu. Preserve the verified SSH/UFW setup and console recovery.

Docker manages networking/firewall rules; published ports must not be assumed to obey UFW's incoming defaults. Keep the host publication explicitly loopback-only and test actual bindings. Do not disable UFW/SELinux/AppArmor, use privileged containers, expose the daemon or mount the Docker socket into the app as a workaround.

## Observed Fedora evidence

Evidence source: student-run commands, supplied terminal output and browser observations.

- Test build/run: `sudo docker compose --profile test run --build --rm --no-deps test` completed with 42 passes and 0 failures, reported by the student.
- App build/start: `sudo docker compose up --build -d app` completed successfully and created the project network/container.
- Build output reported app manifest-list digest `sha256:ec14a46d53c271276fbc3f005c1f38c616eafbc2d8805a016bc671e94f15d72` and image config digest `sha256:0c443f55fda046beca63aff15233386765c6a6cb3a75a5597757f3866a955f37`.
- `sudo docker compose ps`: app running and healthy; published binding `127.0.0.1:3080->3000/tcp`. This is the observed Docker publication, not a separate external-source network test.
- `sudo docker compose exec app id`: `uid=1000(node) gid=1000(node) groups=1000(node)`.
- `sudo docker compose exec app node --version`: `v24.22.3`.
- `sudo docker compose exec app npm --version`: `11.19.1`.
- Browser `/`: student confirms the expected foundation page.
- Browser `/health/live`: student reports status `ok`, service `pcc-esports-signage`.

- Cleanup: student supplied successful `sudo docker compose down` output removing `pcc-signage-dev-app-1` and `pcc-signage-dev_default`; subsequent `sudo docker compose ps -a` returned only column headings, confirming no remaining project containers.

Docker versions below are based on independently inspected installed packages/CLI, not a separately captured privileged `docker version` server response.

## Observed Ubuntu evidence

Official Docker Ubuntu repository setup and package installation completed. Independent fresh SSH checks confirm Engine/CLI29.10.1, containerd2.4.2, Buildx0.39.1 and Compose5.8.1; Docker/containerd active, Docker boot enabled, socket root:docker mode660, no student docker-group membership and zero failed units. The student supplied successful disposable hello-world output and post-installation UFW status: active, deny incoming/allow outgoing/deny routed, with existing restricted SSH allowance unchanged. This is not proof that Docker-published ports obey UFW.

The required build/source/test files were transferred into a fresh check folder via verified SSH without Git history, host dependencies or private planning documents. Dockerfile, Compose and lockfile checksums matched the Fedora originals. The student reports `sudo docker compose --profile test run --build --rm --no-deps test` completed on Ubuntu with42 passes and0 failures. Subsequent student-supplied evidence confirms:

- Both `/` and `/health/live` returned HTTP200 via Ubuntu localhost3080; home returned the expected foundation text and liveness returned `{"status":"ok","service":"pcc-esports-signage"}`.
- `docker compose ps` reported the app running and healthy with `127.0.0.1:3080->3000/tcp` publication.
- `docker compose exec app id` returned `uid=1000(node) gid=1000(node) groups=1000(node)`.
- Observed app Node `v24.22.3` and npm `11.19.1` match Fedora.

The student subsequently confirms the Ubuntu project container list is empty after the requested `docker compose down` / `docker compose ps -a` cleanup sequence. Files and cached images remain, but there is no running project app deployment.

Health status demonstrates configured liveness, not full functionality/security. These results do not certify production readiness or full application functionality.

## Reset and troubleshooting

For this stateless increment, `sudo docker compose down` followed by `sudo docker compose up --build -d app` resets runtime containers without deleting source or images. There are no database volumes to reset. Tests use `--rm` and separate disposable temporary storage; use the test command above to rerun them.

- Daemon unavailable: check `systemctl is-active docker`; Fedora was started manually and may need `sudo systemctl start docker`. Ubuntu's package installation enabled startup.
- Socket permission denied: use the reviewed `sudo docker ...` commands; do not change socket permissions or add docker-group access as a shortcut.
- Build/download error: capture the first failure and check host network/VPN/registry access. The test container's runtime network isolation does not prevent build-time downloads.
- Port conflict: inspect `sudo docker compose ps` and host listeners; preserve WebStorm on3000 and do not broaden the127.0.0.1:3080 binding.
- Unhealthy app: inspect `sudo docker compose logs --tail=80 app` and the local `/health/live` response. Do not disable health/security checks to hide a failure.
- For invalid schedules or future database changes, rerun tests and review expected behavior; do not reset real data or run broad Docker prune commands.

Both current hosts are x86_64. The base is a Debian userspace on the Fedora/Ubuntu host kernel, not an Ubuntu image; other architectures were not run. Root filesystem restrictions and resource limits may require reviewed changes for future SQLite/media features. Existing UFW/SELinux/AppArmor protections remain in place; no public exposure or production approval is implied.
