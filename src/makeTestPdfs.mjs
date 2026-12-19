// Generates three tiny, valid single-page PDFs used as the loan's mandatory documents.
// Run automatically via `pretest`, or on demand: `npm run makepdfs`.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'docs');
mkdirSync(outDir, { recursive: true });

function makePdf(title) {
  const objs = [];
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>');
  const stream = `BT /F1 20 Tf 72 720 Td (${title}) Tj 0 -28 Td /F1 12 Tf (BondVerse SIT test document) Tj ET`;
  objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => (pdf += String(o).padStart(10, '0') + ' 00000 n \n'));
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

const files = {
  'SanctionLetter.pdf': 'Sanction Letter',
  'FacilityAgreement.pdf': 'Facility Agreement',
  'SupplementalLetter.pdf': 'Supplemental Letter',
};
for (const [name, title] of Object.entries(files)) {
  writeFileSync(join(outDir, name), makePdf(title));
  console.log('wrote', join(outDir, name));
}
