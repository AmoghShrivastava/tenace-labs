# Tenace Labs

Minimal static website for Tenace Labs.

## Local preview

Open `index.html` in a browser. No build step is required.

For this workspace, a local preview server is also running at `http://localhost:8001`.

## Hero scene

`robots-scene.js` renders the hero with three.js (loaded from jsDelivr): three
Unitree G1 humanoids running a pass / shoot / rebound drill, plus a Seeed reBot
Arm B601 doing pick-and-place. The G1s use the official model from MuJoCo Menagerie's
`unitree_g1` (BSD-3-Clause, Unitree Robotics; see `assets/g1/LICENSE`), decimated
into `assets/g1/g1.json` + `assets/g1/g1.bin`, and are posed by IK on their real
joints. The reBot arm comes from Seeed's `reBot-DevArm` repository (CERN-OHL-W-2.0;
see `assets/rebot/LICENSE` and `assets/rebot/NOTICE.md`) and is driven by 6D IK.
Both models are converted with `tools/build_robot_meshes.py`.

## Contact form

The inquiry form posts to FormSubmit at `amoghshri1601@gmail.com`. The first real submission may trigger a one-time email confirmation before messages start forwarding.

## Email DNS security

Tenace Labs does not currently send email from `@tenacelabs.com`. Publish strict
SPF and DMARC records in Cloudflare so spoofed mail is rejected. See
`DNS_EMAIL_SECURITY.md` for the exact DNS records and verification commands.

## Browser security headers

The `_headers` file defines Cloudflare Pages security headers, including HSTS,
CSP, clickjacking protection, MIME-sniffing protection, and a restricted browser
permissions policy. The CSP keeps the existing Google Fonts dependency and
FormSubmit contact form working.

## Fast, cheap deployment

Best current path for this site:

1. Create a GitHub repository and push these files.
2. Deploy on Cloudflare Pages, Netlify, or Vercel.
3. Set the build command to blank and the output directory to `/`.
4. Add a custom domain when ready.

For a plain static site like this, Cloudflare Pages or Netlify are usually the fastest free options.
