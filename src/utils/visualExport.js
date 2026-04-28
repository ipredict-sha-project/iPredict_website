import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

const DEFAULT_BACKGROUND = '#f8fafc';

const sanitizeFileName = (name) => String(name || 'export').replace(/[^a-z0-9-_]/gi, '_');

const buildTimestamp = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  return `${yyyy}${mm}${dd}-${hh}${mi}`;
};

const captureElement = async (element, backgroundColor = DEFAULT_BACKGROUND) => {
  if (!element) {
    throw new Error('No element found to export.');
  }

  return html2canvas(element, {
    backgroundColor,
    useCORS: true,
    allowTaint: true,
    scale: Math.min(window.devicePixelRatio || 1, 2),
    width: element.scrollWidth,
    height: element.scrollHeight,
    windowWidth: element.scrollWidth,
    windowHeight: element.scrollHeight,
  });
};

const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportElementAsImage = async ({ element, baseName = 'dashboard', backgroundColor }) => {
  const canvas = await captureElement(element, backgroundColor);
  const fileName = `${sanitizeFileName(baseName)}-${buildTimestamp()}.png`;

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Unable to create image blob.'));
        return;
      }

      downloadBlob(blob, fileName);
      resolve(fileName);
    }, 'image/png');
  });
};

export const exportElementAsPdf = async ({ element, baseName = 'dashboard', backgroundColor }) => {
  const canvas = await captureElement(element, backgroundColor);
  const imageData = canvas.toDataURL('image/png');
  const isLandscape = canvas.width >= canvas.height;
  const pdf = new jsPDF({ orientation: isLandscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 20;
  const renderWidth = pageWidth - margin * 2;
  const renderHeight = (canvas.height * renderWidth) / canvas.width;
  const printableHeight = pageHeight - margin * 2;

  let heightLeft = renderHeight;
  let position = margin;

  pdf.addImage(imageData, 'PNG', margin, position, renderWidth, renderHeight);
  heightLeft -= printableHeight;

  while (heightLeft > 0) {
    position = heightLeft - renderHeight + margin;
    pdf.addPage();
    pdf.addImage(imageData, 'PNG', margin, position, renderWidth, renderHeight);
    heightLeft -= printableHeight;
  }

  const fileName = `${sanitizeFileName(baseName)}-${buildTimestamp()}.pdf`;
  pdf.save(fileName);
  return fileName;
};
