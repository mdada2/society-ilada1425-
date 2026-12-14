import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { downloadBlob } from './downloadUtils';

const MARATHI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export const toNoticeMarathiDigits = (value: string | number): string =>
  String(value ?? '').replace(/\d/g, d => MARATHI_DIGITS[Number(d)] ?? d);

export const normalizeNoticeDigits = (value: string | number): string =>
  String(value ?? '').replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966));

export const formatNoticeNumber = (
  value: string | number,
  useMarathi = false
): string => (useMarathi ? toNoticeMarathiDigits(value) : String(value ?? ''));

export const formatNoticeDateDMY = (dateStr: string, useMarathi = true): string => {
  const raw = normalizeNoticeDigits(String(dateStr || '').trim());
  if (!raw) return '';
  let formatted = raw;
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    formatted = `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }
  return useMarathi ? toNoticeMarathiDigits(formatted) : formatted;
};

export interface ExportShareOptions {
  whatsappShare?: boolean;
  shareTitle?: string;
  shareText?: string;
}

export interface FileExportResult {
  success: boolean;
  method: 'downloaded' | 'native_share' | 'web_share' | 'fallback_download' | 'error';
  dataUrl?: string;
}

/**
 * Renders an element offscreen at its full unclipped scrollWidth so narrow viewports,
 * scroll offsets, dark-mode wrappers, or long single-line farmer names never truncate or wrap.
 */
export const renderHighResCanvas = async (
  element: HTMLElement,
  renderOpts?: { scale?: number; preserveDimensions?: boolean }
): Promise<HTMLCanvasElement> => {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness check failures
    }
  }

  const wrapperId = `notice_export_wrap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-notice-export-wrapper', wrapperId);
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-14000px';
  wrapper.style.top = '0';
  wrapper.style.width = 'max-content';
  wrapper.style.minWidth = '0';
  wrapper.style.backgroundColor = '#ffffff';
  wrapper.style.color = '#000000';
  wrapper.style.zIndex = '-1';
  wrapper.style.pointerEvents = 'none';

  const clone = element.cloneNode(true) as HTMLElement;
  const hasExplicitFixedWidth = Boolean(
    element.style.width &&
      !['auto', 'max-content', '100%', 'fit-content'].includes(element.style.width.trim())
  );
  if (renderOpts?.preserveDimensions || hasExplicitFixedWidth) {
    if (element.style.width) clone.style.width = element.style.width;
    if (element.style.height) clone.style.height = element.style.height;
  } else {
    clone.style.width = 'max-content';
    clone.style.minWidth = element.style.minWidth || '0';
    clone.style.maxWidth = 'none';
  }
  clone.style.transform = 'none';
  clone.style.margin = '0';
  clone.style.boxShadow = 'none';
  // Prevent Blink max-content percentage inflation (e.g., width: '1%' * 100 = 14000px) on Autofit tables
  clone.querySelectorAll('table.notice-sheet-table th, table.notice-sheet-table td').forEach(cell => {
    const htmlCell = cell as HTMLElement;
    if (htmlCell.style.width && htmlCell.style.width.endsWith('%')) {
      htmlCell.style.width = 'auto';
    }
  });

  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  // Ensure any poster <img> assets inside clone are decoded before measuring & html2canvas capture
  const clonedImgs = Array.from(clone.querySelectorAll('img'));
  if (clonedImgs.length > 0) {
    await Promise.all(
      clonedImgs.map(
        img =>
          new Promise<void>(resolve => {
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            const timer = setTimeout(resolve, 2000);
            const done = () => {
              clearTimeout(timer);
              resolve();
            };
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
          })
      )
    );
  }

  await new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );

  const fontMetricsFixStyle = document.createElement('style');
  fontMetricsFixStyle.textContent =
    'body > div > img[src^="data:image/gif;base64,R0lGODlhAQAB"] { display: inline !important; vertical-align: baseline !important; }';
  document.head.appendChild(fontMetricsFixStyle);

  try {
    const measuredWidth = Math.ceil(Math.max(clone.scrollWidth, clone.offsetWidth, 320));
    const measuredHeight = Math.ceil(Math.max(clone.scrollHeight, clone.offsetHeight, 100));
    wrapper.style.width = `${measuredWidth}px`;
    clone.style.width = `${measuredWidth}px`;

    return await html2canvas(clone, {
      scale: renderOpts?.scale ?? (Capacitor.isNativePlatform() ? 2 : 2.5),
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: measuredWidth,
      height: measuredHeight,
      windowWidth: Math.max(measuredWidth + 80, 960),
      windowHeight: measuredHeight + 80,
      scrollX: 0,
      scrollY: 0,
      onclone: (clonedDoc, clonedEl) => {
        // Ensure clean light-mode isolation at exact (0,0) in html2canvas private iframe
        clonedDoc.documentElement.classList.remove('dark');
        clonedDoc.body.style.margin = '0';
        clonedDoc.body.style.padding = '0';
        clonedDoc.body.style.backgroundColor = '#ffffff';
        clonedDoc.body.style.color = '#000000';

        const clonedWrapper = clonedDoc.querySelector(
          `[data-notice-export-wrapper="${wrapperId}"]`
        ) as HTMLElement | null;

        Array.from(clonedDoc.body.children).forEach(child => {
          const el = child as HTMLElement;
          if (el !== clonedWrapper) {
            el.style.display = 'none';
          }
        });

        if (clonedWrapper) {
          clonedWrapper.style.position = 'static';
          clonedWrapper.style.left = '0';
          clonedWrapper.style.top = '0';
          clonedWrapper.style.width = `${measuredWidth}px`;
          clonedWrapper.style.margin = '0';
          clonedWrapper.style.padding = '0';
        }
        if (clonedEl) {
          clonedEl.style.width = `${measuredWidth}px`;
          clonedEl.style.transform = 'none';
          clonedEl.style.margin = '0';
        }
      }
    });
  } finally {
    if (fontMetricsFixStyle.parentNode) {
      document.head.removeChild(fontMetricsFixStyle);
    }
    if (wrapper.parentNode) {
      document.body.removeChild(wrapper);
    }
  }
};

const shareBlobViaPlatform = async (
  blob: Blob,
  filename: string,
  mimeType: string,
  options?: ExportShareOptions
): Promise<FileExportResult> => {
  const shareTitle = options?.shareTitle || filename;
  const shareText = options?.shareText || shareTitle;

  if (!options?.whatsappShare) {
    await downloadBlob(blob, filename);
    return { success: true, method: 'downloaded' };
  }

  if (Capacitor.isNativePlatform()) {
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    const written = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true
    });
    await Share.share({
      title: shareTitle,
      text: shareText,
      url: written.uri,
      dialogTitle: 'WhatsApp वर शेअर करा'
    });
    return { success: true, method: 'native_share' };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: shareTitle,
          text: shareText
        });
        return { success: true, method: 'web_share' };
      }
    } catch (shareErr: any) {
      if (shareErr?.name === 'AbortError') {
        return { success: true, method: 'web_share' };
      }
    }
  }

  // Desktop browser fallback: download file + copy text + open WhatsApp Web
  await downloadBlob(blob, filename);
  if (typeof navigator !== 'undefined' && navigator.clipboard && shareText) {
    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      // Ignore clipboard failures
    }
  }
  if (typeof window !== 'undefined' && shareText) {
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
  }
  return { success: true, method: 'fallback_download' };
};

/**
 * Renders the provided HTMLElement cleanly to an offscreen print iframe on desktop web,
 * preserving single-line text without wrapping, or exports PDF on native Capacitor.
 */
export const printNoticeElement = async (
  element: HTMLElement | null,
  documentTitle: string
): Promise<boolean> => {
  if (!element) return false;
  if (Capacitor.isNativePlatform()) {
    const res = await exportElementAsPdf(
      element,
      documentTitle.replace(/[^\w\u0900-\u097f-]+/g, '_')
    );
    return res.success;
  }

  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return false;
    }

    const origImgs = element.querySelectorAll('img');
    const cloned = element.cloneNode(true) as HTMLElement;
    cloned.querySelectorAll('img').forEach((imgEl, idx) => {
      const resolvedSrc = origImgs[idx]?.src;
      if (resolvedSrc) {
        imgEl.setAttribute('src', resolvedSrc);
      }
    });
    cloned.style.boxShadow = 'none';
    cloned.style.margin = '0 auto';
    cloned.style.width = 'max-content';
    cloned.style.minWidth = element.style.minWidth || '0';
    cloned.style.maxWidth = '100%';

    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="mr">
<head>
  <meta charset="utf-8" />
  <title>${documentTitle.replace(/</g, '&lt;')}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: 'Nirmala UI', 'Noto Sans Devanagari', 'Mangal', Georgia, serif;
    }
    table { border-collapse: collapse; margin: 0 auto; }
    tr { page-break-inside: avoid; }
  </style>
</head>
<body>${cloned.outerHTML}</body>
</html>`);
    doc.close();

    await new Promise<void>(resolve => {
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => {
            if (iframe.parentNode) document.body.removeChild(iframe);
            resolve();
          }, 800);
        }
      }, 250);
    });
    return true;
  } catch (err) {
    console.error('Print notice failed:', err);
    return false;
  }
};

export const exportElementAsPdf = async (
  element: HTMLElement | null,
  filenameBase: string,
  options?: ExportShareOptions
): Promise<FileExportResult> => {
  if (!element) return { success: false, method: 'error' };
  try {
    const canvas = await renderHighResCanvas(element);
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 10;
    const usableWidth = pageWidth - margin * 2;
    const usableHeight = pageHeight - margin * 2;

    const totalImgHeightMm = (canvas.height * usableWidth) / canvas.width;
    if (totalImgHeightMm <= usableHeight) {
      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      pdf.addImage(imgData, 'JPEG', margin, margin, usableWidth, totalImgHeightMm);
    } else {
      const pxPerMm = canvas.width / usableWidth;
      const pageHeightPx = Math.floor(usableHeight * pxPerMm);
      let yPx = 0;
      let pageIndex = 0;
      while (yPx < canvas.height) {
        const sliceHeightPx = Math.min(pageHeightPx, canvas.height - yPx);
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = sliceHeightPx;
        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(canvas, 0, yPx, canvas.width, sliceHeightPx, 0, 0, canvas.width, sliceHeightPx);
        }
        const sliceHeightMm = sliceHeightPx / pxPerMm;
        if (pageIndex > 0) pdf.addPage();
        pdf.addImage(pageCanvas.toDataURL('image/jpeg', 0.94), 'JPEG', margin, margin, usableWidth, sliceHeightMm);
        yPx += sliceHeightPx;
        pageIndex++;
      }
    }

    const blob = pdf.output('blob');
    return await shareBlobViaPlatform(blob, `${filenameBase}.pdf`, 'application/pdf', options);
  } catch (err) {
    console.error('PDF export failed:', err);
    return { success: false, method: 'error' };
  }
};

export const exportElementAsJpg = async (
  element: HTMLElement | null,
  filenameBase: string,
  options?: ExportShareOptions
): Promise<FileExportResult> => {
  if (!element) return { success: false, method: 'error' };
  try {
    const canvas = await renderHighResCanvas(element);
    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(b => resolve(b), 'image/jpeg', 0.95)
    );
    if (!blob) return { success: false, method: 'error' };

    return await shareBlobViaPlatform(blob, `${filenameBase}.jpg`, 'image/jpeg', options);
  } catch (err) {
    console.error('JPG export/share failed:', err);
    return { success: false, method: 'error' };
  }
};
