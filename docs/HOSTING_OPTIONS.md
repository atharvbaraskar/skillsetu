# Hosting options for SkillSetu (Phase J research)

Researched 20 December 2026. **Nothing has been deployed or bought.** Prices come from the sources listed at the end. Most are third-party pages dated October to December 2026, and several of them disagree, so every price must be checked on the provider's own page before paying. Prices exclude 18% GST unless stated.

## What has to run

| Part | Notes |
|---|---|
| PostgreSQL 16 + PostGIS | All data. Needs backups. |
| API (Node) | One process; runs the dispatch, auto-confirm, screening and purge jobs. |
| Web (Next.js) | Mostly static pages plus a small server. |
| Staff console | Static files only, with the headers in docs/SECURITY.md. |
| AI service (Python, OpenCV) | Problem interpretation; document and video screening. |
| Private evidence storage (MinIO, or any S3-compatible store) | Encrypted files. |
| Virus scanner (ClamAV) | Required: uploads are refused while it is down. It keeps its whole signature database in memory and is the largest single piece (estimated, not measured on a server). |
| HTTPS, a domain, e-mail for codes | The team's Gmail app password works for codes at pilot scale. |

**Memory estimate (not measured):** about 3–4 GB in normal use with ClamAV running, more during video screening. **8 GB is the comfortable size and 4 GB is tight.** On this 8 GB laptop the whole stack plus the browser tests ran only with the scanner switched off part of the time.

## Options

| # | Option | Monthly cost | Data in India | Effort | Main risk |
|---|---|---|---|---|---|
| A | **One 8 GB VPS in India, Docker Compose** (the setup already in the repo) | DigitalOcean Bangalore $48; AWS Lightsail Mumbai about $44; E2E Networks about ₹2,800–3,400 | Yes | Low: `docker compose up` behind Caddy or nginx | One machine; backups are our job |
| B | One 4 GB VPS in India | DigitalOcean $24; Lightsail $24; E2E about ₹1,500 | Yes | Low | Tight memory with ClamAV; may need swap or the scanner on a schedule |
| C | **Oracle Cloud Always Free**, Arm, Hyderabad or Mumbai | ₹0 (card verification needed) | Yes | Medium: ARM images must be built (CI builds x86 only today) | Free Arm capacity is now 2 cores and 12 GB, often "out of capacity" in Mumbai; idle machines can be reclaimed; region fixed at sign-up |
| D | Azure for Students credit ($100, no card for students 18+) | B2s (2 vCPU, 4 GB) in Central India about $32.70, so the credit lasts about 3 months | Yes | Low–medium | Ends after the credit; 4 GB is tight |
| E | Split managed services: Vercel (web) + Render or Railway (API, AI) + Neon (Postgres) + Cloudflare R2 (files) | $0 to about $40+, rising with the AI and ClamAV containers | Mostly not | High: five accounts; our background jobs and ClamAV still need an always-on container | Free tiers sleep (Neon after 5 minutes, Render free); Vercel Hobby is for non-commercial use only |
| F | Hetzner (Europe) | CX23 about €4–6 (4 GB); CPX22 about €19–23; prices rose twice in 2026 | No (Europe) | Low | Data outside India; about 150 ms further away; prices unsettled |

**Extras for any option:**
- A `.in` domain: about ₹575–1,150 a year before GST (cheap first-year offers renew higher).
- Backups: DigitalOcean charges 20% (weekly) or 30% (daily) of the droplet price; elsewhere, a nightly `pg_dump` to object storage. Cloudflare R2's free tier covers 10 GB with free egress.
- HTTPS: free with Let's Encrypt.
- Razorpay test mode: free.

**Student credit change:** DigitalOcean's $200 credit left the GitHub Student Pack on 31 July 2026, so it is not available.

## Recommendation

**Option A, an 8 GB VPS in an Indian region, running the existing Compose setup.** It is the smallest change from what is already tested: the same images and the same `compose.yaml`, with a reverse proxy for HTTPS. Data stays in India (simpler under the DPDP Act), and Pune users get low latency. The cheapest credible choices are:

- **E2E Networks**, an Indian provider billing in rupees, about ₹2,800–3,400 a month plus GST;
- **DigitalOcean Bangalore** at $48 a month. It has a familiar control panel and per-second billing, so a demo month costs only the days used.

**If the budget is zero:** try Oracle Always Free in Hyderabad first. It costs nothing but needs ARM image builds and may not have capacity. Keep the Azure for Students credit as a three-month fallback for the evaluation period.

**Not recommended:**
- **E:** too many moving parts for a final-year project, and the background jobs and virus scanner need an always-on server anyway.
- **F:** data and users would be on different continents.

## Your choice

Pick one of:

1. **E2E Networks**, 8 GB
2. **DigitalOcean Bangalore**, 8 GB
3. **AWS Lightsail Mumbai**, 8 GB
4. **Oracle Always Free**
5. **Azure for Students**
6. **Something else**

Also say whether to buy a `.in` domain, and which name.

After you choose, I will prepare a deployment branch. You create the account and pay; I never handle payment details or keys. It will contain:

- a production Compose override: a reverse proxy with HTTPS and the security headers for the staff console, `trust proxy` set to that proxy, and production environment checks such as test keys only, `DEV_MAILBOX` and `DEMO_TOOLS` off;
- a nightly database backup;
- a deployment and restore runbook.

I will ask again before the first deployment.

## Sources
- Hetzner: [Better Stack review](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/), [Hetzner regular performance page](https://www.hetzner.com/cloud/regular-performance/), [AgentDeals Hetzner 2026](https://agentdeals.dev/hetzner-pricing-2026), [Devshot Hetzner pricing](https://devshot.co/blog/hetzner-cloud-pricing), [CostGoat calculator](https://costgoat.com/pricing/hetzner), [Stackrates Hetzner](https://stackrates.ai/hosting/hetzner/), [Remarkable Cloud](https://remarkablecloud.com/blog/hetzner-alternatives/)
- DigitalOcean: [DigitalOcean India pricing guide](https://github.com/mnqx70/digitalocean-india-pricing), [digitalpritam DigitalOcean India](https://www.digitalpritam.in/digitalocean-vps-india/), [Datanet DigitalOcean India](https://www.datanethosting.com/blog/best-digitalocean-partners-india-cloud-hosting/), [VPS Comparison review](https://www.vpscomparison.com/reviews/digitalocean/)
- AWS Lightsail: [CloudBurn Lightsail pricing](https://cloudburn.io/blog/amazon-lightsail-pricing), [Stackrates Lightsail](https://stackrates.ai/hosting/aws-lightsail/), [itforsme Lightsail India](https://www.itforsme.in/pricing/aws-lightsail-india)
- Oracle: [DEV: free tier now 2 cores/12 GB](https://dev.to/karthik_yk/oracles-famous-free-4-core24gb-arm-tier-is-now-2-core12gb-check-the-docs-2jln), [Free VPS India 2026](https://hostethical.com/blog/free-vps-india), [Oracle Mumbai out of capacity](https://www.codewing.app/blog/oracle-cloud-free-arm-vps-mumbai-out-of-capacity), [Oracle free tier review](https://space-node.net/blog/oracle-vps-free-tier-review-2026)
- Student credits: [GitHub discussion on DigitalOcean leaving the pack](https://github.com/orgs/community/discussions/201240), [Student pack benefits 2026](https://studentdevguide.dev/github-student-developer-pack-benefits/)
- Azure: [AzureSpeed Central India prices](https://www.azurespeed.com/AzureVmPricing/Regions/centralindia), [AzureSpeed B2s](https://www.azurespeed.com/AzureVmPricing/Standard_B2s), [itforsme Azure India](https://www.itforsme.in/pricing/azure-india)
- E2E Networks: [technicaladda VPS India](https://www.technicaladda.in/vps-providers-india/), [IndiaGPU VPS prices](https://indiagpu.com/vps/), [top5india E2E review](https://www.top5india.com/web-hosting/reviews/e2e-networks/)
- Managed services: [Neon plans](https://neon.com/docs/introduction/plans), [Neon free plan limits](https://neon.com/faqs/free-plan-limits-and-quotas), [Cloudflare R2 pricing 2026](https://flarelog.dev/cloudflare-r2-pricing), [R2 free tier](https://nayankyada.com/blog/cloudflare-r2-pricing-2026-free-tier-limits-egress-costs-when-to-upgrade), [Render pricing](https://render-web.onrender.com/pricing), [Render free vs starter](https://actualdatabase.com/render-free-vs-starter-pricing/), [Railway pricing 2026](https://devshot.co/blog/railway-pricing), [Vercel Hobby commercial clause](https://convika.com/compare/vercel-hobby-commercial-use/), [Vercel pricing explained](https://massivegrid.com/blog/vercel-pricing-explained-2026/)
- Domains: [Domain India fees](https://domainindia.com/support/kb/domain-registration-fees), [Domain Register India price list](https://www.domainregisterindia.com/domain-price-list), [Webhost365 .in](https://webhost365.net/in/domains/)
