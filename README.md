# LingoBound EPUB Checker

A small, privacy-first EPUB structural checker that runs entirely in the browser. It was extracted from the free tool at [LingoBound](https://lingobound.com/tools/epub-checker) so it can be studied, self-hosted, and improved independently.

## What it checks

- EPUB mimetype and `META-INF/container.xml`
- OPF package document, manifest, and spine
- Title, language, and EPUB version metadata
- EPUB 3 navigation document or EPUB 2 NCX
- Missing files declared in the manifest
- Readable HTML/XHTML documents in reading order
- Presence of encrypted-resource metadata

## Privacy

The selected EPUB is read by JavaScript in the current browser tab. The file is not uploaded to LingoBound or another server. The page loads [JSZip](https://stuk.github.io/jszip/) from jsDelivr, but book data is never sent to that CDN.

If you need a fully offline deployment, download JSZip 3.10.1, serve it locally, and replace the CDN script URL in `index.html`.

## Run locally

No build step is required:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Scope and limitations

This is a fast structural preflight, not a replacement for the official [EPUBCheck](https://www.w3.org/publishing/epubcheck/) validator. It does not remove DRM, certify accessibility, or guarantee identical rendering across reading systems. `META-INF/encryption.xml` may describe ordinary font obfuscation as well as protected resources, so the checker reports its presence without attempting decryption.

## Security

EPUB contents are treated as data. The checker parses XML and displays extracted values with `textContent`; it does not execute scripts or render book HTML.

## Contributing

Issues and small pull requests are welcome. Useful next steps include automated fixtures, offline JSZip packaging, accessibility checks, and deeper EPUB 2 coverage.

## License

[MIT](LICENSE)
