# SSL / TLS Certificates

Two paths:

| Path | When | Cost |
|------|------|------|
| **A. Let's Encrypt (Certbot)** | Domain points at this server | Free, auto-renews |
| **B. Paid certificate (CSR)** | Client buys from a CA (Sectigo, DigiCert, GoDaddy…) | Paid, renew yearly by hand |

> Automated: `sudo DOMAIN=example.com EMAIL=you@example.com ./scripts/ssl-setup.sh`

---

## A. Let's Encrypt

```bash
sudo apt update && sudo apt install -y certbot python3-certbot-nginx

# Issue + automatically edit the Nginx site + add HTTP→HTTPS redirect
sudo certbot --nginx -d example.com -d www.example.com --redirect

# Issue only (you edit Nginx yourself)
sudo certbot certonly --nginx -d example.com
```

Requirements: the domain's **A record** points to the server IP, port **80** is open, and an Nginx
`server_name` matching the domain is enabled.

### Renewal

Certbot installs a **systemd timer** that renews automatically — no cron needed.

```bash
systemctl list-timers | grep certbot   # confirm the timer exists
sudo certbot renew --dry-run           # test renewal
sudo certbot certificates              # list certs + expiry dates
```

Files live in `/etc/letsencrypt/live/<domain>/` → use `fullchain.pem` and `privkey.pem`.

---

## B. Paid certificate (CSR workflow)

### 1. Generate private key + CSR (on the server)

```bash
sudo mkdir -p /etc/ssl/example.com && cd /etc/ssl/example.com
sudo openssl req -new -newkey rsa:2048 -nodes \
  -keyout server.key -out server.csr \
  -subj "/C=EG/ST=Cairo/L=Cairo/O=Your Company/CN=example.com"
sudo chmod 600 server.key
```

| Flag | Meaning |
|------|---------|
| `-newkey rsa:2048` | Create a new 2048-bit RSA key |
| `-nodes` | Don't encrypt the key with a passphrase (Nginx must read it unattended) |
| `CN=` | **Common Name** — must be the exact domain (use `*.example.com` for wildcard) |

> 🔐 `server.key` never leaves the server. Only `server.csr` is sent to the CA.

### 2. Send `server.csr` to the CA / client

```bash
cat server.csr   # copy everything including the BEGIN/END lines
```

### 3. Domain validation (HTTP file method)

The CA gives you a file like `ABC123.txt`. Put it under the site's web root:

```bash
sudo mkdir -p /var/www/example.com/.well-known/pki-validation
sudo cp ABC123.txt /var/www/example.com/.well-known/pki-validation/
curl http://example.com/.well-known/pki-validation/ABC123.txt   # must return the file
```

If it returns 403/404, make sure Nginx isn't blocking dot-folders (`location ~ /\.(?!well-known)`).

### 4. Build the bundle (order matters: your cert first, then the CA chain)

```bash
cat example_com.crt example_com.ca-bundle | sudo tee bundle.crt > /dev/null
```

### 5. Point Nginx at it and reload

```nginx
ssl_certificate     /etc/ssl/example.com/bundle.crt;
ssl_certificate_key /etc/ssl/example.com/server.key;
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

### 6. Verify

```bash
# Key and cert must match (the two hashes must be identical)
openssl x509 -noout -modulus -in bundle.crt | openssl md5
openssl rsa  -noout -modulus -in server.key | openssl md5

# Expiry date
openssl x509 -in bundle.crt -noout -enddate

# What the live server actually serves
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates
```

Online: [SSL Labs](https://www.ssllabs.com/ssltest/) · [Why No Padlock](https://www.whynopadlock.com/)

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `key values mismatch` on `nginx -t` | Cert was issued for another CSR/key — compare modulus hashes (step 6) |
| Works in browser, fails on mobile / curl | Incomplete chain — rebuild `bundle.crt` with the `.ca-bundle` |
| Certbot: `Connection refused` / timeout | Port 80 closed (ufw or cloud firewall) or DNS not pointing here yet |
| Certbot: `Could not find a matching server block` | Add `server_name example.com;` to an enabled site first |
| Mixed-content warnings | App still emits `http://` URLs (WordPress: update `siteurl`/`home`; Laravel: `APP_URL` + trusted proxies) |
