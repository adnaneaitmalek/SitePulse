# SitePulse

SitePulse is a website audit tool for turning Lighthouse results and Chrome visitor data into practical next steps. The ADN-16 preview includes the URL format checker and methodology page. Live audits require the ADN-17 PageSpeed integration.

## Local development

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. With GNU Make installed, use `make install` to install dependencies, `make` or `make dev` to start development, and `make check` to run lint, type checking, and tests. Use `make build` followed by `make start` for a local production preview.

The Vercel preview uses the Next.js preset and requires no environment variables for this foundation.

See the [v1 product and engineering brief](docs/sitepulse-v1.md) for the journey, design system and audit contract.
