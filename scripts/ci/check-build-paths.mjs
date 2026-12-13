// Validate Git's NUL-delimited manifest before Vite or tinyglobby runs.
// Apply the path policy independently of picomatch (CVE-2026-138148).
let manifest = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) manifest += chunk;
if (!manifest.endsWith('\0') || manifest.length === 1 || /[\r\n\u2028\u2029]/u.test(manifest)) {
  throw new Error('Expected a nonempty Git file list with single-line paths.');
}
