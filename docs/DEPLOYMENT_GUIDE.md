# Deploying SkillSetu on Oracle Cloud Always Free

The team chose this host in Phase J (docs/HOSTING_OPTIONS.md). Cost: ₹0, within the Always Free limits. Oracle asks for a card to verify identity; staying within Always Free resources is not charged.

**What runs where:**
- one ARM virtual machine (2 OCPU, 12 GB) runs everything with Docker Compose;
- only Caddy listens on the internet (ports 80 and 443), with free HTTPS certificates;
- the site and the staff console use free sslip.io addresses derived from the server's IP.

**Choices this deployment applies (recorded in PRODUCT_BLUEPRINT):**
- Sign-up verifies the e-mail only, through your Gmail app password. Phone numbers are kept and shown as not verified, because there is no SMS provider. The API refuses to start in this mode unless e-mail is SMTP, the addresses are HTTPS and cookies are secure. The development mailbox and demo tools stay off.
- No demo accounts on the public server: their passwords are in this repository. Staff accounts are created with fresh passwords and authenticator codes (step 7).

You do steps 1–4 (account, machine, network, access). I never handle your Oracle login, card, SSH key or `.env` secrets.

## 1. Account and region
1. Sign up at cloud.oracle.com.
2. Choose **India South (Hyderabad)** as the home region. It cannot be changed later. Mumbai works too but often has no free ARM capacity.
3. Stay on the Always Free tier.

## 2. The machine
1. Compute → Instances → Create.
2. Image **Ubuntu 24.04** (it must be the aarch64 build). Shape **VM.Standard.A1.Flex**, 2 OCPU, 12 GB memory.
3. Boot volume 100 GB (the free tier allows 200 GB in total).
4. Add your SSH public key.
5. If it says "out of host capacity", retry later. Free ARM capacity comes and goes.

Oracle may reclaim an Always Free machine that stays idle for 7 days. A running SkillSetu is light, so check the console now and then.

## 3. Network
1. In the instance's subnet security list, add ingress rules for TCP 80 and TCP 443 (and UDP 443 for HTTP/3) from `0.0.0.0/0`.
2. Limit SSH (TCP 22) to your own IP if you can.
3. Oracle's Ubuntu images also block ports in the machine's own firewall, so on the server run:
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p udp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

## 4. Docker and the code
```bash
sudo apt-get update && sudo apt-get -y upgrade && sudo apt-get -y install unattended-upgrades git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker
git clone <your SkillSetu repository URL> skillsetu && cd skillsetu
git checkout <the release branch or tag>
```
For a private repository, use a read-only deploy key or a fine-grained token; never put it in `.env`.

## 5. Settings
```bash
bash deploy/init-server.sh <server-public-IP> <your-email-for-certificate-notices>
nano .env   # fill SMTP_USER, SMTP_PASS (a Gmail app password) and MAIL_FROM
```
- The script writes `.env` with fresh random secrets (file mode 600) and prints the two addresses, for example `https://skillsetu.140-238-1-2.sslip.io` and `https://staff.140-238-1-2.sslip.io`. It never prints a secret.
- Optional: Razorpay **test** keys. The webhook URL is `https://<site address>/api/v1/webhooks/razorpay`, now reachable from Razorpay.

## 6. Start
```bash
docker compose -f compose.yaml -f deploy/compose.prod.yaml up -d --build
docker compose -f compose.yaml -f deploy/compose.prod.yaml ps
```
- The first build takes a while on 2 ARM cores. On its first start ClamAV downloads its virus signatures; uploads are refused until it is ready, then work.
- Migrations run automatically (the `migrate` service), and every later start replays them safely.
- Never use `down -v`: it deletes the database, the files and the backups.

## 7. The first staff account
```bash
seed=$(python3 -c "import base64,os; print(base64.b32encode(os.urandom(20)).decode())")
read -rsp "Staff password (16+ characters): " pw; echo
docker compose -f compose.yaml -f deploy/compose.prod.yaml run --rm \
  -e STAFF_EMAIL=<staff e-mail> -e STAFF_PASSWORD="$pw" -e STAFF_TOTP_SEED="$seed" -e STAFF_ROLE=super_admin \
  -e AUTH_KEY="$(grep '^AUTH_KEY=' .env | cut -d= -f2)" \
  migrate node services/api/dist/staff.mjs
echo "Add this key to an authenticator app, then clear the terminal: $seed"
unset pw seed
```
Repeat with `STAFF_ROLE=verifier`, `finance` or `support` for other staff. `AUTH_KEY` comes from `.env`; it encrypts the authenticator key in the database.

## 8. Check
- `curl -fsS https://<site address>/api/v1/health` returns `{"status":"ok",…}`.
- Open the site:
  - register as a customer with a real e-mail;
  - the code arrives by e-mail and the phone step is skipped;
  - the profile says the phone is not verified.
- Open the staff address and sign in with the staff account and authenticator code.
- Response headers: the site has its Content-Security-Policy; the staff console has `script-src 'self'` and `X-Robots-Tag: noindex`.

## Backups
- The `backup` service writes a `pg_dump` every 24 hours and keeps 14 days in the `v2_backups` volume. The volume sits on the boot volume, which Oracle encrypts.
- Copy one off the server at least weekly. The file contains personal data, so keep it private and never put it in Git:
  ```bash
  docker compose -f compose.yaml -f deploy/compose.prod.yaml exec backup ls -l /backups
  docker compose -f compose.yaml -f deploy/compose.prod.yaml cp backup:/backups/<file> ./
  scp ubuntu@<server>:skillsetu/<file> .   # from your laptop, then delete it from the home folder
  ```
- Restore into the running database (stop the API first so nothing writes):
  ```bash
  docker compose -f compose.yaml -f deploy/compose.prod.yaml stop api
  docker compose -f compose.yaml -f deploy/compose.prod.yaml cp <file> db:/tmp/restore.dump
  docker compose -f compose.yaml -f deploy/compose.prod.yaml exec db pg_restore -U skillsetu_v2 -d skillsetu_v2 --clean --if-exists /tmp/restore.dump
  docker compose -f compose.yaml -f deploy/compose.prod.yaml start api
  ```
- Evidence files are in the `v2_storage` volume and are already encrypted. For a full copy, also archive that volume.

## Updates
```bash
git pull && docker compose -f compose.yaml -f deploy/compose.prod.yaml up -d --build
```
The `migrate` service applies new migrations before the API starts. To go back, check out the previous tag and run the same command. Migrations only add, and their rollbacks keep data.

## What is checked automatically
The CI job `deploy-check` checks four things:
- the combined Compose file is valid and only Caddy is published;
- the Caddyfile is valid;
- the PostGIS image builds for ARM and x86;
- every migration applies to that image, twice.

`services/api/test/public-deploy.integration.ts` covers the public sign-up mode and the rate limits behind the proxy.
