import { CERTIFICATE_LOCALE_STRINGS } from '../shared/certificateLocales.ts';
import { resolveCertificateType } from '../shared/learning.ts';
import type { AppLanguage, Certificate } from '../shared/types.ts';

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x, y + i * lineHeight);
  }
  return lines.length;
}

function drawScallopedSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  label: string
) {
  const points = 22;
  const total = points * 2;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < total; i++) {
    const angle = (Math.PI * 2 * i) / total - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#113066';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, innerR * 0.84, 0, Math.PI * 2);
  ctx.fillStyle = '#163C7E';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#5B92EC';
  ctx.stroke();

  // Check emblem
  ctx.beginPath();
  ctx.moveTo(cx - 22, cy - 12);
  ctx.lineTo(cx - 6, cy + 5);
  ctx.lineTo(cx + 24, cy - 26);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#7DD3FC';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 20px "Plus Jakarta Sans", "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SKILLIQ', cx, cy + 28);

  // Pill label below seal
  const pillW = Math.max(220, ctx.measureText(label).width + 44);
  const pillH = 38;
  const px = cx - pillW / 2;
  const py = cy + outerR + 14;
  ctx.fillStyle = '#113066';
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 19);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 18px "Cairo", "DM Sans", sans-serif';
  ctx.fillText(label, cx, py + pillH / 2 + 1);
  ctx.restore();
}

export async function downloadCertificatePdf(
  certificate: Certificate,
  verificationUrl: string,
  certLanguage: AppLanguage = 'en',
  lessonCount?: number
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pdfWidth = doc.internal.pageSize.getWidth();
  const pdfHeight = doc.internal.pageSize.getHeight();
  const strings = CERTIFICATE_LOCALE_STRINGS[certLanguage];
  const isArabic = certLanguage === 'ar';
  const certDesignType = resolveCertificateType(certificate);
  const isProjectCert = certDesignType === 'project';

  const issuedDate = new Date(certificate.issuedAt).toLocaleDateString(strings.dateLocale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const completionCopy = isProjectCert
    ? typeof lessonCount === 'number' && lessonCount > 0
      ? strings.projectCompletedWithCount(lessonCount)
      : strings.projectCompletedFallback
    : typeof lessonCount === 'number' && lessonCount > 0
      ? strings.completedWithCount(lessonCount)
      : strings.completedFallback;

  const pdfFilename = isProjectCert
    ? `SKILLIQ-Project-Certificate-${certificate.certificateId}.pdf`
    : `SKILLIQ-Certificate-${certificate.certificateId}.pdf`;

  try {
    if (typeof document !== 'undefined') {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      const canvas = document.createElement('canvas');
      canvas.width = 2400;
      canvas.height = 1697;
      const ctx = canvas.getContext('2d');

      if (ctx) {
        const W = canvas.width;
        const H = canvas.height;

        if (isProjectCert) {
          // ------------------------------------------------------------------
          // Bauhaus Project Certificate Canvas Renderer (2400 x 1697)
          // ------------------------------------------------------------------
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, W, H);

          const bandW = 816; // ~34%
          const tileW = bandW / 2; // 408
          const tileH = H / 4; // 424.25

          if (isArabic) {
            ctx.save();
            ctx.translate(W, 0);
            ctx.scale(-1, 1);
          }

          const clipTile = (col: number, row: number, drawFn: (x: number, y: number, w: number, h: number) => void) => {
            const tx = col * tileW;
            const ty = row * tileH;
            ctx.save();
            ctx.beginPath();
            ctx.rect(tx, ty, tileW, tileH);
            ctx.clip();
            drawFn(tx, ty, tileW, tileH);
            ctx.restore();
          };

          // R1C1
          clipTile(0, 0, (x, y, w, h) => {
            ctx.fillStyle = '#7B68B8';
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#50B8B0';
            ctx.beginPath();
            ctx.arc(x, y + h, w * 0.98, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(x, y + h, w * 0.65, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#50B8B0';
            ctx.beginPath();
            ctx.arc(x, y + h * 0.74, w * 0.18, 0, Math.PI * 2);
            ctx.fill();
          });

          // R1C2
          clipTile(1, 0, (x, y, w, h) => {
            ctx.fillStyle = '#F39224';
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + w, y);
            ctx.lineTo(x, y + h);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#212263';
            ctx.beginPath();
            ctx.moveTo(x + w, y);
            ctx.lineTo(x + w, y + h);
            ctx.lineTo(x, y + h);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(x + w, y, w * 0.67, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#50B8B0';
            ctx.beginPath();
            ctx.arc(x + w, y, w * 0.36, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#50B8B0';
            ctx.beginPath();
            ctx.arc(x + w * 0.34, y + h * 0.35, w * 0.075, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(x + w * 0.63, y + h * 0.68, w * 0.075, 0, Math.PI * 2);
            ctx.fill();
          });

          // R2C1
          clipTile(0, 1, (x, y, w, h) => {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#212263';
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + w * 0.49, y + h * 0.51);
            ctx.lineTo(x, y + h);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#F39224';
            ctx.beginPath();
            ctx.moveTo(x + w, y);
            ctx.lineTo(x + w, y + h);
            ctx.lineTo(x, y + h);
            ctx.closePath();
            ctx.fill();
          });

          // R2C2
          clipTile(1, 1, (x, y, w, h) => {
            ctx.fillStyle = '#7B68B8';
            ctx.fillRect(x, y, w / 2, h);
            ctx.fillStyle = '#F39224';
            ctx.fillRect(x + w / 2, y, w / 2, h / 2);
            ctx.fillStyle = '#50B8B0';
            ctx.fillRect(x + w * 0.65, y + h * 0.15, w * 0.2, h * 0.2);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(x + w / 2, y + h / 2, w / 2, h / 2);
            ctx.fillStyle = '#212263';
            ctx.fillRect(x + w * 0.65, y + h * 0.65, w * 0.2, h * 0.2);
          });

          // R3C1
          clipTile(0, 2, (x, y, w, h) => {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#212263';
            ctx.beginPath();
            ctx.moveTo(x + w, y);
            ctx.lineTo(x + w, y + h);
            ctx.lineTo(x, y + h);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#F39224';
            ctx.beginPath();
            ctx.roundRect(x + w * 0.19, y + h * 0.57, w * 0.62, h * 0.45, 24);
            ctx.fill();

            ctx.fillStyle = '#50B8B0';
            ctx.beginPath();
            ctx.arc(x + w * 0.5, y + h * 0.46, w * 0.23, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#212263';
            ctx.beginPath();
            ctx.arc(x + w * 0.5, y + h * 0.46, w * 0.105, 0, Math.PI * 2);
            ctx.fill();
          });

          // R3C2
          clipTile(1, 2, (x, y, w, h) => {
            ctx.fillStyle = '#212263';
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#50B8B0';
            ctx.beginPath();
            ctx.arc(x + w, y, w * 0.47, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#F39224';
            ctx.beginPath();
            ctx.arc(x, y + h, w * 0.47, 0, Math.PI * 2);
            ctx.fill();
          });

          // R4C1
          clipTile(0, 3, (x, y, w, h) => {
            ctx.fillStyle = '#212263';
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#7B68B8';
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + w * 0.66, y);
            ctx.lineTo(x, y + h * 0.66);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#F39224';
            ctx.beginPath();
            ctx.arc(x + w, y + h, w * 0.47, 0, Math.PI * 2);
            ctx.fill();
          });

          // R4C2
          clipTile(1, 3, (x, y, w, h) => {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#7B68B8';
            ctx.beginPath();
            ctx.arc(x, y, w, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#50B8B0';
            ctx.beginPath();
            ctx.arc(x, y, w * 0.47, 0, Math.PI * 2);
            ctx.fill();
          });

          // Top-right sheet concentric corner arcs (auto-mirrored to top-left for Arabic)
          ctx.save();
          ctx.fillStyle = '#50B8B0';
          ctx.beginPath();
          ctx.arc(W, 0, 350, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#F39224';
          ctx.beginPath();
          ctx.arc(W, 0, 186, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          if (isArabic) {
            ctx.restore();
          }

          // Typography area
          const textX = isArabic ? W - bandW - 135 : bandW + 135;
          const maxBodyW = W - bandW - 260;
          ctx.direction = isArabic ? 'rtl' : 'ltr';
          ctx.textAlign = isArabic ? 'right' : 'left';
          ctx.textBaseline = 'middle';

          // Eyebrow
          ctx.fillStyle = '#F39224';
          ctx.font = '700 32px "Cairo", "DM Sans", sans-serif';
          ctx.fillText(strings.projectEyebrow, textX, 235);

          // Main Heading
          ctx.fillStyle = '#212263';
          ctx.font = '800 94px "Cairo", "Plus Jakarta Sans", sans-serif';
          ctx.fillText(strings.projectHeading, textX, 340);

          // Subheading
          ctx.fillStyle = 'rgba(33, 34, 99, 0.86)';
          ctx.font = '500 38px "Cairo", "DM Sans", sans-serif';
          ctx.fillText(strings.projectSubheading, textX, 420);

          // Presented To
          ctx.fillStyle = 'rgba(33, 34, 99, 0.8)';
          ctx.font = '600 28px "Cairo", "DM Sans", sans-serif';
          ctx.fillText(strings.projectPresentedTo, textX, 575);

          // Recipient Name
          ctx.fillStyle = '#F39224';
          ctx.font = '700 92px "Cairo", "Plus Jakarta Sans", sans-serif';
          ctx.fillText(certificate.studentName, textX, 710);

          // Dotted horizontal line under name
          ctx.save();
          ctx.strokeStyle = '#212263';
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.setLineDash([2, 18]);
          ctx.beginPath();
          if (isArabic) {
            ctx.moveTo(textX, 785);
            ctx.lineTo(textX - Math.min(maxBodyW, 1020), 785);
          } else {
            ctx.moveTo(textX, 785);
            ctx.lineTo(textX + Math.min(maxBodyW, 1020), 785);
          }
          ctx.stroke();
          ctx.restore();

          // Completion copy & Project title
          ctx.fillStyle = '#64748B';
          ctx.font = '400 32px "Cairo", "DM Sans", sans-serif';
          const copyLines = drawWrappedText(ctx, completionCopy, textX, 875, maxBodyW, 46);

          ctx.fillStyle = '#212263';
          ctx.font = '700 40px "Cairo", "Plus Jakarta Sans", sans-serif';
          drawWrappedText(ctx, certificate.courseTitle, textX, 895 + copyLines * 48, maxBodyW, 52);

          // Footer 2 columns
          const col1X = isArabic ? W - bandW - 135 : bandW + 135;
          const col2X = isArabic ? W - bandW - 760 : bandW + 760;
          const lineW = 480;
          const lineY = 1365;

          const drawFooterCol = (cxStart: number, topText: string, topFont: string, topColor: string, label: string, rightNote: string) => {
            ctx.save();
            ctx.textAlign = isArabic ? 'right' : 'left';
            ctx.fillStyle = topColor;
            ctx.font = topFont;
            ctx.fillText(topText, cxStart, lineY - 42);

            ctx.textAlign = isArabic ? 'left' : 'right';
            ctx.fillStyle = '#94A3B8';
            ctx.font = '500 21px "IBM Plex Mono", "DM Sans", sans-serif';
            const noteX = isArabic ? cxStart - lineW : cxStart + lineW;
            ctx.fillText(rightNote, noteX, lineY - 36);

            ctx.strokeStyle = 'rgba(33, 34, 99, 0.72)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(cxStart, lineY);
            ctx.lineTo(isArabic ? cxStart - lineW : cxStart + lineW, lineY);
            ctx.stroke();

            ctx.textAlign = isArabic ? 'right' : 'left';
            ctx.fillStyle = '#212263';
            ctx.font = '800 24px "Cairo", "DM Sans", sans-serif';
            ctx.fillText(label, cxStart, lineY + 42);
            ctx.restore();
          };

          drawFooterCol(
            col1X,
            issuedDate,
            '700 32px "Cairo", "DM Sans", sans-serif',
            '#212263',
            strings.dateColumnLabel,
            certificate.certificateId
          );

          drawFooterCol(
            col2X,
            certificate.creatorName,
            isArabic ? '700 34px "Cairo", sans-serif' : '400 54px "Great Vibes", cursive',
            '#7B68B8',
            strings.creatorSignatureLabel,
            isArabic ? strings.creatorRole : certificate.creatorName.slice(0, 26)
          );

          // Verification URL subtle line at bottom
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#94A3B8';
          ctx.font = '500 18px "IBM Plex Mono", monospace';
          ctx.fillText(verificationUrl, isArabic ? 135 : bandW + 135, H - 72);

          if (certificate.revoked) {
            ctx.save();
            ctx.translate(W / 2, H / 2);
            ctx.rotate(-0.22);
            ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
            ctx.strokeStyle = '#DC2626';
            ctx.lineWidth = 8;
            ctx.fillRect(-320, -70, 640, 140);
            ctx.strokeRect(-320, -70, 640, 140);
            ctx.fillStyle = '#DC2626';
            ctx.textAlign = 'center';
            ctx.font = '700 72px "Cairo", "Plus Jakarta Sans", serif';
            ctx.fillText(strings.revokedStamp, 0, 4);
            ctx.restore();
          }

          const dataUrl = canvas.toDataURL('image/png');
          doc.addImage(dataUrl, 'PNG', 0, 0, pdfWidth, pdfHeight);
          doc.save(pdfFilename);
          return;
        }

        ctx.direction = isArabic ? 'rtl' : 'ltr';

        // Crisp white surface + subtle radial paper tint
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, W, H);
        const rad = ctx.createRadialGradient(W / 2, H * 0.36, 40, W / 2, H * 0.36, 950);
        rad.addColorStop(0, 'rgba(65, 119, 210, 0.05)');
        rad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = rad;
        ctx.fillRect(0, 0, W, H);

        // Corner ribbons
        const tri = (pts: Array<[number, number]>, color: string) => {
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
        };

        // Top-Left
        tri([[0, 0], [340, 0], [0, 340]], '#4177D2');
        tri([[0, 0], [255, 0], [0, 255]], '#113066');
        // Top-Right
        tri([[W - 290, 0], [W, 0], [W, 290]], '#113066');
        tri([[W - 210, 80], [W, 290], [W, 360], [W - 210, 150]], '#4177D2');
        // Bottom-Left
        tri([[0, H - 360], [210, H - 150], [210, H - 80], [0, H - 290]], '#4177D2');
        tri([[0, H - 280], [280, H], [0, H]], '#113066');
        // Bottom-Right
        tri([[W - 340, H], [W, H - 340], [W, H]], '#4177D2');
        tri([[W - 255, H], [W, H - 255], [W, H]], '#113066');

        // Double inner frame
        ctx.strokeStyle = '#113066';
        ctx.lineWidth = 5;
        ctx.strokeRect(72, 68, W - 144, H - 136);
        ctx.strokeStyle = 'rgba(65, 119, 210, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(92, 88, W - 184, H - 176);

        // Header
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0D2757';
        ctx.font = isArabic
          ? '700 112px "Cairo", sans-serif'
          : '700 108px "Arvo", Georgia, serif';
        ctx.fillText(strings.heading, W / 2, 275);

        // Subheader with hairlines
        ctx.font = isArabic
          ? '700 42px "Cairo", sans-serif'
          : '700 36px "Arvo", Georgia, serif';
        const subWidth = ctx.measureText(strings.subheading).width;
        ctx.fillText(strings.subheading, W / 2, 375);
        ctx.strokeStyle = '#0D2757';
        ctx.lineWidth = 4;
        const gap = subWidth / 2 + 34;
        ctx.beginPath();
        ctx.moveTo(W / 2 - gap - 140, 375);
        ctx.lineTo(W / 2 - gap, 375);
        ctx.moveTo(W / 2 + gap, 375);
        ctx.lineTo(W / 2 + gap + 140, 375);
        ctx.stroke();

        // Presented to
        ctx.fillStyle = '#475569';
        ctx.font = '500 34px "Cairo", "DM Sans", sans-serif';
        ctx.fillText(strings.presentedTo, W / 2, 500);

        // Student Name
        ctx.fillStyle = '#2E65C8';
        ctx.font = isArabic
          ? '700 96px "Cairo", sans-serif'
          : '400 124px "Great Vibes", cursive';
        ctx.fillText(certificate.studentName, W / 2, 650);

        // Gradient blue rule under name
        const lineGrad = ctx.createLinearGradient(W * 0.22, 0, W * 0.78, 0);
        lineGrad.addColorStop(0, 'rgba(65,119,210,0)');
        lineGrad.addColorStop(0.5, '#4177D2');
        lineGrad.addColorStop(1, 'rgba(65,119,210,0)');
        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(W * 0.22, 730);
        ctx.lineTo(W * 0.78, 730);
        ctx.stroke();

        // Course copy & title
        ctx.fillStyle = '#475569';
        ctx.font = '400 32px "Cairo", "DM Sans", sans-serif';
        drawWrappedText(ctx, completionCopy, W / 2, 825, 1450, 44);

        ctx.fillStyle = '#0D2757';
        ctx.font = isArabic
          ? '700 44px "Cairo", sans-serif'
          : '700 42px "Arvo", Georgia, serif';
        drawWrappedText(ctx, certificate.courseTitle, W / 2, 925, 1480, 56);

        // Footer blocks
        const leftX = isArabic ? W - 560 : 560;
        const rightX = isArabic ? 560 : W - 560;

        // Creator block
        ctx.fillStyle = '#3B71CC';
        ctx.font = isArabic
          ? '700 44px "Cairo", sans-serif'
          : '400 58px "Great Vibes", cursive';
        ctx.fillText(certificate.creatorName, leftX, 1265);
        ctx.strokeStyle = '#113066';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(leftX - 200, 1308);
        ctx.lineTo(leftX + 200, 1308);
        ctx.stroke();
        ctx.fillStyle = '#0D2757';
        ctx.font = '700 28px "Cairo", "Arvo", serif';
        ctx.fillText(certificate.creatorName.toUpperCase().slice(0, 28), leftX, 1358);
        ctx.fillStyle = '#64748B';
        ctx.font = '600 22px "Cairo", "DM Sans", sans-serif';
        ctx.fillText(strings.creatorRole.toUpperCase(), leftX, 1398);

        // Center Seal
        drawScallopedSeal(ctx, W / 2, 1275, 108, 95, strings.verifiedSealLabel);

        // Date & ID block
        ctx.fillStyle = '#3B71CC';
        ctx.font = isArabic
          ? '700 44px "Cairo", sans-serif'
          : '400 58px "Great Vibes", cursive';
        ctx.fillText(strings.academyName, rightX, 1265);
        ctx.strokeStyle = '#113066';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(rightX - 200, 1308);
        ctx.lineTo(rightX + 200, 1308);
        ctx.stroke();
        ctx.fillStyle = '#0D2757';
        ctx.font = '700 28px "Cairo", "Arvo", serif';
        ctx.fillText(issuedDate.toUpperCase(), rightX, 1358);
        ctx.fillStyle = '#475569';
        ctx.font = '600 23px "IBM Plex Mono", monospace';
        ctx.fillText(certificate.certificateId, rightX, 1398);

        // Verification URL footer
        ctx.direction = 'ltr';
        ctx.fillStyle = '#64748B';
        ctx.font = '500 20px "IBM Plex Mono", monospace';
        ctx.fillText(verificationUrl, W / 2, 1555);

        if (certificate.revoked) {
          ctx.save();
          ctx.translate(W / 2, H / 2);
          ctx.rotate(-0.22);
          ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
          ctx.strokeStyle = '#DC2626';
          ctx.lineWidth = 8;
          ctx.fillRect(-320, -70, 640, 140);
          ctx.strokeRect(-320, -70, 640, 140);
          ctx.fillStyle = '#DC2626';
          ctx.font = '700 72px "Cairo", "Arvo", serif';
          ctx.fillText(strings.revokedStamp, 0, 4);
          ctx.restore();
        }

        const dataUrl = canvas.toDataURL('image/png');
        doc.addImage(dataUrl, 'PNG', 0, 0, pdfWidth, pdfHeight);
        doc.save(pdfFilename);
        return;
      }
    }
  } catch {
    // Fall back to direct vector PDF rendering below
  }

  // Fallback vector PDF (non-DOM environments)
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pdfWidth, pdfHeight, 'F');
  if (isProjectCert) {
    doc.setFillColor(33, 34, 99);
    doc.rect(0, 0, 88, pdfHeight, 'F');
    doc.setFillColor(243, 146, 36);
    doc.rect(44, 0, 44, 52, 'F');
    doc.setFillColor(80, 184, 176);
    doc.circle(pdfWidth, 0, 38, 'F');
    doc.setTextColor(33, 34, 99);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.text(strings.projectHeading, 108, 52);
    doc.setFontSize(24);
    doc.setTextColor(243, 146, 36);
    doc.text(certificate.studentName, 108, 102);
    doc.setTextColor(33, 34, 99);
    doc.setFontSize(14);
    doc.text(certificate.courseTitle, 108, 132);
    doc.setFontSize(10);
    doc.text(`${issuedDate} · ${certificate.certificateId}`, 108, 178);
    doc.text(verificationUrl, 108, 194);
    doc.save(pdfFilename);
    return;
  }
  doc.setDrawColor(17, 48, 102);
  doc.setLineWidth(0.7);
  doc.rect(8, 8, pdfWidth - 16, pdfHeight - 16);
  doc.setTextColor(13, 39, 87);
  doc.setFont('times', 'bold');
  doc.setFontSize(34);
  doc.text('CERTIFICATE', pdfWidth / 2, 42, { align: 'center' });
  doc.setFontSize(26);
  doc.setTextColor(46, 101, 200);
  doc.text(certificate.studentName, pdfWidth / 2, 92, { align: 'center' });
  doc.setTextColor(13, 39, 87);
  doc.setFontSize(15);
  doc.text(certificate.courseTitle, pdfWidth / 2, 125, { align: 'center' });
  doc.setFontSize(10);
  doc.text(`${certificate.certificateId} · ${issuedDate}`, pdfWidth / 2, 178, { align: 'center' });
  doc.text(verificationUrl, pdfWidth / 2, 194, { align: 'center' });
  doc.save(pdfFilename);
}
