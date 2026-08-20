const MAX_BYTES = 100 * 1024 * 1024;

const fileInput = document.querySelector('#epubFile');
const dropZone = document.querySelector('#checkerDrop');
const results = document.querySelector('#checkerResults');
const statusHeading = document.querySelector('#checkerStatus');
const facts = document.querySelector('#checkerFacts');
const log = document.querySelector('#checkerLog');
const chapters = document.querySelector('#checkerChapters');
const chapterList = document.querySelector('#checkerChapterList');
const anotherButton = document.querySelector('#checkAnother');

function parseXml(source) {
  const documentNode = new DOMParser().parseFromString(source, 'application/xml');
  if (documentNode.querySelector('parsererror')) throw new Error('The EPUB contains damaged XML.');
  return documentNode;
}

function normalizePath(value) {
  const parts = [];
  String(value).split('/').forEach((part) => {
    if (!part || part === '.') return;
    if (part === '..') parts.pop();
    else parts.push(part);
  });
  return parts.join('/');
}

function safeDecode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function resolvePath(baseFile, relativePath) {
  const clean = safeDecode(String(relativePath).split(/[?#]/)[0]);
  const directory = baseFile.includes('/') ? baseFile.slice(0, baseFile.lastIndexOf('/') + 1) : '';
  return normalizePath(`${directory}${clean}`);
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function addCheck(checks, level, title, detail) { checks.push({ level, title, detail }); }

function renderFacts(items) {
  facts.replaceChildren();
  items.forEach(([term, description]) => {
    const wrapper = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = term;
    dd.textContent = description || 'Not declared';
    wrapper.append(dt, dd);
    facts.append(wrapper);
  });
}

function renderChecks(checks) {
  log.replaceChildren();
  checks.forEach((check, index) => {
    const item = document.createElement('li');
    item.dataset.level = check.level;
    const number = document.createElement('span');
    const copy = document.createElement('div');
    const title = document.createElement('strong');
    const detail = document.createElement('p');
    number.textContent = String(index + 1).padStart(2, '0');
    title.textContent = check.title;
    detail.textContent = check.detail;
    copy.append(title, detail);
    item.append(number, copy);
    log.append(item);
  });
}

function renderChapters(items) {
  chapterList.replaceChildren();
  items.slice(0, 50).forEach((chapter, index) => {
    const item = document.createElement('li');
    const position = document.createElement('span');
    const path = document.createElement('code');
    position.textContent = String(index + 1).padStart(2, '0');
    path.textContent = chapter;
    item.append(position, path);
    chapterList.append(item);
  });
  if (items.length > 50) {
    const item = document.createElement('li');
    item.textContent = `…and ${items.length - 50} more spine items`;
    chapterList.append(item);
  }
  chapters.hidden = !items.length;
}

async function inspectEpub(file) {
  if (!file.name.toLowerCase().endsWith('.epub')) throw new Error('Choose a file with the .epub extension.');
  if (file.size > MAX_BYTES) throw new Error('This file is larger than the 100 MB local inspection limit.');
  if (!globalThis.JSZip) throw new Error('The EPUB package reader did not load. Refresh and try again.');

  const checks = [];
  const zip = await globalThis.JSZip.loadAsync(await file.arrayBuffer());
  const paths = Object.keys(zip.files);

  const mimetype = zip.file('mimetype');
  const mimetypeValue = mimetype ? (await mimetype.async('text')).trim() : '';
  if (mimetypeValue === 'application/epub+zip') addCheck(checks, 'pass', 'EPUB mimetype is present', 'The package identifies itself as application/epub+zip.');
  else addCheck(checks, 'error', 'EPUB mimetype is missing or incorrect', 'Readers may reject a package without the exact EPUB mimetype file.');

  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) throw new Error('META-INF/container.xml is missing, so the package document cannot be located.');
  const container = parseXml(await containerFile.async('text'));
  const packagePath = container.getElementsByTagNameNS('*', 'rootfile')[0]?.getAttribute('full-path');
  if (!packagePath || !zip.file(packagePath)) throw new Error('The container points to a package document that is missing.');
  addCheck(checks, 'pass', 'Container locates the package document', packagePath);

  const packageDocument = parseXml(await zip.file(packagePath).async('text'));
  const packageNode = packageDocument.documentElement;
  const version = packageNode.getAttribute('version') || 'Not declared';
  const title = packageDocument.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim() || '';
  const language = packageDocument.getElementsByTagNameNS('*', 'language')[0]?.textContent?.trim() || '';
  const manifestItems = [...packageDocument.getElementsByTagNameNS('*', 'item')].map((item) => ({
    id: item.getAttribute('id') || '',
    href: item.getAttribute('href') || '',
    mediaType: item.getAttribute('media-type') || '',
    properties: item.getAttribute('properties') || '',
  }));
  const manifest = new Map(manifestItems.map((item) => [item.id, item]));
  const missingResources = manifestItems.filter((item) => item.href && !zip.file(resolvePath(packagePath, item.href)));
  if (missingResources.length) addCheck(checks, 'error', `${missingResources.length} manifest resources are missing`, missingResources.slice(0, 3).map((item) => item.href).join(', '));
  else addCheck(checks, 'pass', 'Manifest resources resolve', `${manifestItems.length} declared resources were found in the package.`);

  const spineIds = [...packageDocument.getElementsByTagNameNS('*', 'itemref')].map((item) => item.getAttribute('idref') || '').filter(Boolean);
  const brokenSpine = spineIds.filter((id) => !manifest.has(id));
  const readingOrder = spineIds.map((id) => manifest.get(id)).filter(Boolean).map((item) => resolvePath(packagePath, item.href));
  if (!spineIds.length) addCheck(checks, 'error', 'Reading order is empty', 'No spine item references were found.');
  else if (brokenSpine.length) addCheck(checks, 'error', 'Reading order has broken references', `${brokenSpine.length} spine IDs are absent from the manifest.`);
  else addCheck(checks, 'pass', 'Reading order is connected', `${spineIds.length} spine items resolve through the manifest.`);

  const navItem = manifestItems.find((item) => item.properties.split(/\s+/).includes('nav'));
  const ncxItem = manifestItems.find((item) => /ncx/i.test(item.mediaType));
  if (navItem || ncxItem) addCheck(checks, 'pass', 'Navigation document is declared', navItem?.href || ncxItem?.href || 'Navigation found');
  else addCheck(checks, 'warn', 'No navigation document was detected', 'The ebook may open, but readers may not show a usable table of contents.');

  if (title && language) addCheck(checks, 'pass', 'Core metadata is present', `Title and language (${language}) are declared.`);
  else addCheck(checks, 'warn', 'Core metadata is incomplete', `${title ? '' : 'Title is missing. '}${language ? '' : 'Language is missing.'}`.trim());

  const readableChapters = readingOrder.filter((path) => /\.(xhtml|html|htm)$/i.test(path));
  if (readableChapters.length) addCheck(checks, 'pass', 'Chapter files are ready for extraction', `${readableChapters.length} HTML or XHTML documents appear in reading order.`);
  else addCheck(checks, 'error', 'No readable chapter files were found', 'The spine does not resolve to HTML or XHTML content documents.');

  if (zip.file('META-INF/encryption.xml')) addCheck(checks, 'warn', 'Encrypted-resource metadata is present', 'This can describe font obfuscation or protected resources; inspect rights before processing.');

  const errors = checks.filter((check) => check.level === 'error').length;
  const warnings = checks.filter((check) => check.level === 'warn').length;
  return {
    checks,
    readingOrder,
    summary: errors ? 'This EPUB needs attention' : warnings ? 'Usable EPUB with a few warnings' : 'Healthy EPUB package',
    facts: [
      ['File', file.name], ['Size', formatBytes(file.size)], ['Title', title], ['Language', language],
      ['EPUB version', version], ['Chapters', String(readableChapters.length)], ['Package files', String(paths.length)],
      ['Manifest assets', String(manifestItems.length)],
    ],
  };
}

async function handleFile(file) {
  if (!file) return;
  dropZone.hidden = true;
  results.hidden = false;
  statusHeading.textContent = 'Checking the package…';
  facts.replaceChildren();
  log.replaceChildren();
  chapters.hidden = true;
  try {
    const report = await inspectEpub(file);
    statusHeading.textContent = report.summary;
    renderFacts(report.facts);
    renderChecks(report.checks);
    renderChapters(report.readingOrder);
  } catch (error) {
    statusHeading.textContent = 'This file could not be inspected';
    renderFacts([['File', file.name], ['Size', formatBytes(file.size)]]);
    renderChecks([{ level: 'error', title: 'Inspection stopped', detail: error instanceof Error ? error.message : 'The file is not a readable EPUB package.' }]);
  }
}

fileInput.addEventListener('change', () => handleFile(fileInput.files?.[0]));
['dragenter', 'dragover'].forEach((eventName) => dropZone.addEventListener(eventName, (event) => { event.preventDefault(); dropZone.dataset.dragging = 'true'; }));
['dragleave', 'drop'].forEach((eventName) => dropZone.addEventListener(eventName, (event) => { event.preventDefault(); delete dropZone.dataset.dragging; }));
dropZone.addEventListener('drop', (event) => handleFile(event.dataTransfer?.files?.[0]));
anotherButton.addEventListener('click', () => {
  fileInput.value = '';
  results.hidden = true;
  dropZone.hidden = false;
  fileInput.focus();
});
