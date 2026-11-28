# Vectali CLI

Convert images and download SVG/PDF/EPS/DXF using existing Vectali API credits. No purchases, no automatic retries. Node.js 26+.

```sh
git clone https://github.com/vectali/vectali-cli.git
cd vectali-cli && npm install && npm test
export VECTALI_API_KEY=... # set privately; never paste the key into prompts or Git
node dist/cli.js allowance
node dist/cli.js convert logo.png --idempotency-key your-request-uuid -o logo.svg
node dist/cli.js download CONVERSION_UUID --format pdf -o logo.pdf
```

Run `node dist/cli.js --help` for options. The request key is printed before upload; reuse it with the same bytes after an uncertain network failure. Existing output files are never overwritten. Limits: 10 MiB, 4 million pixels, 4096 per side. A successful conversion spends one existing API credit; downloads do not. [API keys](https://app.vectali.com/api) · [Generation source](https://github.com/vectali/api-tooling).
